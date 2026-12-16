import type { Logger } from 'pino';
import type { AppConfig } from '../config.js';
import type { Repos } from '../db/index.js';
import type { BadwordEntry } from '../db/repositories/badwords.js';
import { analyzeLinks } from '../filters/linkFilter.js';
import { buildWordMatcher, type CompiledMatcher } from '../filters/wordMatcher.js';
import { Cooldown } from '../middlewares/cooldown.js';
import type { FloodLimiter } from '../middlewares/floodLimiter.js';
import type { LinkStrikes } from '../middlewares/linkStrikes.js';
import type { GroupGateway, InboundMessage } from '../ports.js';
import { dayStamp, mentionTag } from '../utils.js';
import type { WarnService } from './warnService.js';

/** Роли, которые bot-слой вычислил для этого сообщения. */
export interface SenderInfo {
  isSelf: boolean;
  isAdmin: boolean;
  botIsAdmin: boolean;
}

type Violation =
  | { kind: 'badword'; hit: string }
  | { kind: 'link'; hosts: string[] }
  | { kind: 'spam' };

export interface ModerationDeps {
  repos: Repos;
  gateway: GroupGateway;
  config: AppConfig;
  logger: Logger;
  linkStrikes: LinkStrikes;
  floodLimiter: FloodLimiter;
  warns: WarnService;
  now?: () => number;
}

/**
 * Конвейер автомодерации группового сообщения:
 * статистика → пропуск админов/бота → стоп-слова → анти-ссылки → анти-спам.
 * Одно сообщение — максимум одно наказание (первое сработавшее правило).
 */
export class ModerationHandler {
  private readonly matcherCache = new Map<string, { signature: string; matcher: CompiledMatcher }>();
  /** Чтобы не спамить «я не админ» на каждое нарушение — максимум раз в час на чат. */
  private readonly noAdminNotice = new Cooldown(60 * 60 * 1000);

  constructor(private readonly deps: ModerationDeps) {}

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now();
  }

  /**
   * Конвейер автомодерации. Возвращает true, если сообщение «обработано»
   * (нарушение — наказано или хотя бы зафиксировано): по нему FAQ-автоответ
   * не запускается, чтобы бот не отвечал на удалённый спам.
   */
  async handle(msg: InboundMessage, info: SenderInfo): Promise<boolean> {
    const d = this.deps;
    if (info.isSelf) return true;

    d.repos.stats.trackMessage(msg.chatJid, msg.senderJid, dayStamp(new Date(msg.timestampMs)));
    if (info.isAdmin) return false; // админов группы не модерируем (им можно и FAQ)

    const settings = d.repos.chats.get(msg.chatJid);
    const violation = this.detect(msg, settings.antilink, settings.antispam);
    if (!violation) return false;

    if (!info.botIsAdmin) {
      d.logger.warn({ chat: msg.chatJid, kind: violation.kind }, 'violation detected but bot is not a group admin');
      if (this.noAdminNotice.ready(msg.chatJid, this.now())) {
        await this.safeSend(
          msg.chatJid,
          '⚠️ Вижу нарушение правил, но у меня нет прав администратора в этой группе — модерация невозможна. Пожалуйста, выдайте мне права администратора.',
        );
      }
      return true;
    }

    const deleted = await this.safeDelete(msg);
    if (deleted) {
      d.repos.stats.trackDeleted(msg.chatJid, msg.senderJid, dayStamp(new Date(msg.timestampMs)));
    }

    const tag = mentionTag(msg.senderJid);
    switch (violation.kind) {
      case 'badword':
        d.logger.info({ chat: msg.chatJid, user: msg.senderJid, hit: violation.hit }, 'badword message deleted');
        d.repos.adminLog.add(msg.chatJid, msg.senderJid, 'badword', violation.hit);
        await this.safeSend(
          msg.chatJid,
          `🤬 ${tag}, сообщение удалено: запрещённое слово («${violation.hit}»).`,
          [msg.senderJid],
        );
        break;

      case 'link': {
        const key = `${msg.chatJid}|${msg.senderJid}`;
        const strikes = d.linkStrikes.record(key, this.now());
        d.logger.info({ chat: msg.chatJid, user: msg.senderJid, hosts: violation.hosts, strikes }, 'link deleted');
        d.repos.adminLog.add(msg.chatJid, msg.senderJid, 'link', violation.hosts.join(', '));
        if (strikes >= 2) {
          d.linkStrikes.reset(key);
          await d.warns.applyWarn(
            msg.chatJid,
            msg.senderJid,
            `повторная ссылка вне белого списка (${violation.hosts.join(', ')})`,
            null,
          );
        } else {
          await this.safeSend(
            msg.chatJid,
            `🔗 ${tag}, ссылки здесь запрещены: домен ${violation.hosts[0]} не в белом списке. Ещё одна ссылка — и будет предупреждение.`,
            [msg.senderJid],
          );
        }
        break;
      }

      case 'spam':
        d.logger.info({ chat: msg.chatJid, user: msg.senderJid }, 'flood detected');
        d.repos.adminLog.add(msg.chatJid, msg.senderJid, 'spam', 'флуд-контроль');
        await d.warns.applyWarn(
          msg.chatJid,
          msg.senderJid,
          `флуд: больше ${d.config.spamMaxMessages} сообщений за ${d.config.spamWindowSeconds} сек`,
          null,
        );
        break;
    }
    return true;
  }

  private detect(msg: InboundMessage, antilinkOn: boolean, antispamOn: boolean): Violation | null {
    const d = this.deps;

    // Анти-спам считаем ДО ранних выходов: сообщения, срезанные стоп-словами
    // или анти-ссылками, тоже входят во флуд-окно (иначе серия нарушений
    // никогда не дойдёт до лимитера и лимит никогда не сработает).
    let spamExceeded = false;
    if (antispamOn) {
      const key = `${msg.chatJid}|${msg.senderJid}`;
      const count = d.floodLimiter.record(key, this.now());
      if (count > d.config.spamMaxMessages) {
        d.floodLimiter.reset(key); // иначе каждое следующее сообщение — снова триггер
        spamExceeded = true;
      }
    }

    if (msg.text !== '') {
      // 1. Стоп-слова (список сам по себе является включением фильтра)
      const entries = d.repos.badwords.list(msg.chatJid);
      if (entries.length > 0) {
        const matcher = this.getMatcher(msg.chatJid, entries);
        const hit = matcher.test(msg.text);
        if (hit !== null) return { kind: 'badword', hit };
      }

      // 2. Анти-ссылки
      if (antilinkOn) {
        const whitelist = new Set<string>([...d.config.linkWhitelist, ...d.repos.whitelist.list(msg.chatJid)]);
        const analysis = analyzeLinks(msg.text, whitelist);
        if (analysis.violatingHosts.length > 0) {
          return { kind: 'link', hosts: analysis.violatingHosts };
        }
      }
    }

    // 3. Анти-спам — самый низкий приоритет: сработает, только если не срезало раньше
    if (spamExceeded) return { kind: 'spam' };

    return null;
  }

  /**
   * Флуд-контроль для командных сообщений (роутер уже отработал команду).
   * Сюда попадают только сообщения, распознанные как известные команды:
   * они не модерируются по содержимому, но считаются во флуд-окне.
   */
  async handleCommandFlood(msg: InboundMessage): Promise<void> {
    const d = this.deps;
    const settings = d.repos.chats.get(msg.chatJid);
    if (!settings.antispam) return;
    const key = `${msg.chatJid}|${msg.senderJid}`;
    const count = d.floodLimiter.record(key, this.now());
    if (count <= d.config.spamMaxMessages) return;
    d.floodLimiter.reset(key);
    const deleted = await this.safeDelete(msg);
    if (deleted) {
      d.repos.stats.trackDeleted(msg.chatJid, msg.senderJid, dayStamp(new Date(msg.timestampMs)));
    }
    d.logger.info({ chat: msg.chatJid, user: msg.senderJid }, 'command flood detected');
    await d.warns.applyWarn(
      msg.chatJid,
      msg.senderJid,
      `флуд командами: больше ${d.config.spamMaxMessages} сообщений за ${d.config.spamWindowSeconds} сек`,
      null,
    );
  }

  private getMatcher(chatJid: string, entries: BadwordEntry[]): CompiledMatcher {
    const signature = entries.map((e) => `${e.isRegex ? 're' : 'lit'}:${e.pattern}`).join('\n');
    const cached = this.matcherCache.get(chatJid);
    if (cached && cached.signature === signature) return cached.matcher;
    const matcher = buildWordMatcher(entries);
    for (const e of matcher.errors) {
      this.deps.logger.warn({ chat: chatJid, pattern: e.pattern, error: e.error }, 'bad regex in badwords, skipped');
    }
    this.matcherCache.set(chatJid, { signature, matcher });
    return matcher;
  }

  /** Удалить сообщение. Возвращает true, только если WhatsApp подтвердил удаление. */
  private async safeDelete(msg: InboundMessage): Promise<boolean> {
    try {
      await this.deps.gateway.deleteMessage(msg.chatJid, msg.messageId, msg.senderJid, msg.fromMe, msg.rawKey);
      return true;
    } catch (err) {
      this.deps.logger.warn({ err, chat: msg.chatJid, messageId: msg.messageId }, 'failed to delete message');
      return false;
    }
  }

  private async safeSend(chatJid: string, text: string, mentions?: string[]): Promise<void> {
    try {
      await this.deps.gateway.sendText(chatJid, text, mentions);
    } catch (err) {
      this.deps.logger.warn({ err, chat: chatJid }, 'failed to send moderation notice');
    }
  }
}
