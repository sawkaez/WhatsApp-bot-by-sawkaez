import type { BotIdentity, LidResolver } from '../ports.js';
import { jidMatch } from './jids.js';

/**
 * Кто такой бот. Принимает либо снапшот sock.user (в тестах), либо live-геттер
 * `() => sock.user` (в проде): в Baileys v7 sock.user — живой геттер над
 * creds.me, который появляется только после привязки. Если взять снапшот до
 * привязки, бот навсегда останется «без лица» и перестанет узнавать себя
 * в списке админов. Если передан LID-резолвер, запрос дополнительно
 * расширяется известными алиасами. Структурный тип: без импорта типов Baileys.
 */
export class BaileysIdentity implements BotIdentity {
  private readonly source: () => unknown;

  constructor(
    sockUser: unknown | (() => unknown),
    private readonly lidMappings?: LidResolver,
  ) {
    this.source = typeof sockUser === 'function' ? (sockUser as () => unknown) : () => sockUser;
  }

  private ownIds(): string[] {
    const u = (this.source() ?? {}) as { id?: unknown; lid?: unknown; phoneNumber?: unknown };
    return [u.id, u.lid, u.phoneNumber].filter(
      (v): v is string => typeof v === 'string' && v.length > 0,
    );
  }

  /** Известные собственные идентификаторы (для логов). */
  get knownIds(): readonly string[] {
    return this.ownIds();
  }

  isSelf(jid: string | null | undefined): boolean {
    if (!jid) return false;
    const own = this.ownIds();
    if (own.length === 0) return false;
    const candidates = this.lidMappings?.aliases(jid) ?? [jid];
    return own.some((o) => candidates.some((c) => jidMatch(o, c)));
  }
}
