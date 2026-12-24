import type { Logger } from 'pino';
import type { AppConfig } from '../config.js';
import type { Repos } from '../db/index.js';
import type { ChatCleaner } from '../handlers/chatCleaner.js';
import type { MuteScheduler } from '../middlewares/muteScheduler.js';
import type { BotIdentity, ChatRoles, GroupGateway, InboundMessage } from '../ports.js';
import type { WarnService } from '../handlers/warnService.js';
import { parseCommand } from './args.js';
import type { Command, CommandContext } from './types.js';
import { adminCommands, everyoneCommands, HELP_SECTIONS } from './registry.js';
import { jidMatch } from '../wa/jids.js';

export interface CommandRouterDeps {
  repos: Repos;
  gateway: GroupGateway;
  roles: ChatRoles;
  identity: BotIdentity;
  config: AppConfig;
  warns: WarnService;
  mutes: MuteScheduler;
  cleaner: ChatCleaner;
  announcements: import('../announcements/engine.js').AnnouncementEngine;
  faq: import('../handlers/faq.js').FaqHandler;
  logger: Logger;
}

/**
 * Диспетчер команд. Возвращает true, если текст был командой (и обработан),
 * чтобы автомодерация могла пропустить его.
 */
export class CommandRouter {
  private readonly commands = new Map<string, Command>();
  private readonly helpText: string;

  constructor(private readonly deps: CommandRouterDeps) {
    for (const cmd of [...everyoneCommands, ...adminCommands]) {
      this.commands.set(cmd.name, cmd);
    }
    this.helpText = HELP_SECTIONS.map((s) => `*${s.title}*\n${s.lines.join('\n')}`).join('\n\n');
  }

  get help(): string {
    return this.helpText;
  }

  /** Владелец бота: точное совпадение по JID или через LID-алиасы. */
  isOwner(senderJid: string): boolean {
    const owners = this.deps.config.ownerJids;
    if (owners.length === 0) return false;
    const candidates = this.deps.repos.lidMappings.aliases(senderJid);
    return owners.some((o) => candidates.some((c) => jidMatch(o, c)));
  }

  /** Текст — известная команда (без её выполнения). */
  isCommand(text: string): boolean {
    const parsed = parseCommand(text, this.deps.config.prefix);
    return parsed !== null && this.commands.has(parsed.name);
  }

  /**
   * Отказ «нет прав»: короткое сообщение, которое само удаляется через
   * ADMIN_DENIAL_DELETE_SECONDS секунд, чтобы не засорять чат.
   */
  private async denyNoRights(chatJid: string, text = '⛔ У вас нет прав администратора.'): Promise<void> {
    let sentId: string | null = null;
    try {
      sentId = await this.deps.gateway.sendText(chatJid, text);
    } catch {
      return;
    }
    const ttl = this.deps.config.adminDenialDeleteSec;
    if (!sentId || ttl <= 0) return;
    const t = setTimeout(() => {
      this.deps.gateway.deleteMessage(chatJid, sentId, '', true).catch(() => undefined);
    }, ttl * 1000);
    t.unref?.();
  }

  async dispatch(msg: InboundMessage, isGroup: boolean, raw: unknown): Promise<boolean> {
    const d = this.deps;
    const parsed = parseCommand(msg.text, d.config.prefix);
    if (!parsed) return false;

    const cmd = this.commands.get(parsed.name);
    // Неизвестная «команда» — это обычное сообщение: возвращаем false,
    // чтобы оно прошло автомодерацию (иначе «!a !a !a…» обходил бы анти-спам).
    if (!cmd) return false;

    const ctx: CommandContext = {
      msg,
      chatJid: msg.chatJid,
      senderJid: msg.senderJid,
      isGroup,
      parsed,
      raw,
    };

    try {
      // --- Проверки доступа ---
      if (cmd.groupOnly && !isGroup) {
        await d.gateway.sendText(ctx.chatJid, '⛔ Эта команда работает только в группах.');
        return true;
      }

      if (cmd.adminOnly && isGroup) {
        // Владелец бота (BOT_OWNER) имеет доступ в любой группе; LID-форма
        // учитывается через резолвер маппингов.
        const isOwner = this.isOwner(ctx.senderJid);
        const isAdmin = isOwner || (await d.roles.isGroupAdmin(ctx.chatJid, ctx.senderJid));
        if (!isAdmin) {
          await this.denyNoRights(ctx.chatJid);
          return true;
        }
        if (cmd.ownerOnly && !isOwner) {
          await this.denyNoRights(ctx.chatJid, '⛔ Эта команда доступна только владельцу бота (BOT_OWNER).');
          return true;
        }
      }

      if (cmd.needsBotAdmin && isGroup) {
        const botAdmin = await d.roles.isBotAdmin(ctx.chatJid);
        if (!botAdmin) {
          await d.gateway.sendText(
            ctx.chatJid,
            '⚠️ Для этой команды мне нужны права администратора группы. Назначьте меня администратором и попробуйте снова.',
          );
          return true;
        }
      }

      const reply = await cmd.run(ctx, {
        repos: d.repos,
        gateway: d.gateway,
        roles: d.roles,
        identity: d.identity,
        config: d.config,
        warns: d.warns,
        mutes: d.mutes,
        cleaner: d.cleaner,
        announcements: d.announcements,
        faq: d.faq,
        logger: d.logger,
        helpText: this.helpText,
      });

      if (reply) {
        await d.gateway.sendText(ctx.chatJid, reply);
      }
    } catch (err) {
      d.logger.error({ err, chat: ctx.chatJid, cmd: parsed.name }, 'command failed');
      await d.gateway
        .sendText(ctx.chatJid, `❌ Не удалось выполнить команду «${cmd.name}». Детали — в логах бота.`)
        .catch(() => undefined);
    }
    return true;
  }
}
