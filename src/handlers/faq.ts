import type { Logger } from 'pino';
import type { AppConfig } from '../config.js';
import { resolveFaq, type FaqMatch } from '../assistant/faqResolver.js';
import type { Repos } from '../db/index.js';
import { Cooldown } from '../middlewares/cooldown.js';
import type { GroupGateway, InboundMessage } from '../ports.js';

export interface FaqHandlerDeps {
  repos: Repos;
  gateway: GroupGateway;
  config: AppConfig;
  logger: Logger;
  now?: () => number;
}

/** Нечёткий поиск квадратичен по длине: без лимита один длинный «!ask» подвешивал бота на десятки секунд. */
const MAX_QUESTION_LENGTH = 300;

/**
 * Эвристика «похоже на вопрос»: вопросительный знак или вводное вопросительное слово.
 * Граница слова — через lookahead: \b в JS не работает с кириллицей.
 */
const QUESTION_START =
  /^(как|что|чем|где|когда|почему|зачем|кто|сколько|какой|какая|какие|какое|можно ли|есть ли|а можно|подскажите|кто-нибудь)(?![\p{L}\p{N}_])/iu;

export function looksLikeQuestion(text: string): boolean {
  const t = text.trim();
  if (t.length < 8 || t.length > MAX_QUESTION_LENGTH) return false;
  if (t.includes('?')) return true;
  return QUESTION_START.test(t);
}

/**
 * FAQ-помощник: нечёткий поиск ответа по базе группы + кулдауны,
 * чтобы бот не спамил одинаковыми ответами.
 */
export class FaqHandler {
  private readonly entryCooldown: Cooldown;
  private readonly userCooldown = new Cooldown(10_000);

  constructor(private readonly deps: FaqHandlerDeps) {
    this.entryCooldown = new Cooldown(Math.max(deps.config.faqCooldownSec, 1) * 1000);
  }

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now();
  }

  /** Найти лучший ответ (без побочных эффектов). */
  ask(chatJid: string, question: string): FaqMatch | null {
    const entries = this.deps.repos.faq.list(chatJid);
    if (entries.length === 0) return null;
    return resolveFaq(question.slice(0, MAX_QUESTION_LENGTH), entries, { threshold: this.deps.config.faqThreshold });
  }

  /** Явная команда !ask — отвечает всегда (кулдаун не применяется). */
  answerText(chatJid: string, question: string): string {
    const match = this.ask(chatJid, question);
    if (!match) {
      return '🤔 Не нашёл подходящего ответа в FAQ. Спросите администраторов или посмотрите список: !faq';
    }
    return `💡 ${match.entry.answer}`;
  }

  /**
   * Автоответ на обычное сообщение, похожее на вопрос. Возвращает true,
   * если ответ отправлен. Кулдауны: на повтор той же темы в группе и на пользователя.
   */
  async maybeAnswer(msg: InboundMessage): Promise<boolean> {
    const d = this.deps;
    if (!d.config.faqAutoAnswer) return false;
    const text = msg.text.trim();
    if (!looksLikeQuestion(text)) return false;

    const match = this.ask(msg.chatJid, text);
    if (!match) return false;

    const now = this.now();
    if (!this.userCooldown.ready(`${msg.chatJid}|u|${msg.senderJid}`, now)) return false;
    if (!this.entryCooldown.ready(`${msg.chatJid}|q|${match.entry.id}`, now)) return false;

    try {
      await d.gateway.sendText(msg.chatJid, `💡 ${match.entry.answer}`);
      d.repos.adminLog.add(msg.chatJid, msg.senderJid, 'faq', `автоответ на «${match.question}»`);
      d.logger.info({ chat: msg.chatJid, user: msg.senderJid, faqId: match.entry.id, confidence: match.confidence }, 'faq auto-answer');
      return true;
    } catch (err) {
      d.logger.warn({ err, chat: msg.chatJid }, 'faq answer failed');
      return false;
    }
  }
}
