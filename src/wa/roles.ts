import type { Logger } from 'pino';
import type { BotIdentity, ChatRoles, LidResolver } from '../ports.js';
import { isLidJid, isPnJid, jidMatch } from './jids.js';
import type { GroupMetadataCache } from './metadataCache.js';

interface Participant {
  id: string;
  admin: 'admin' | 'superadmin' | null;
  /** PN-форма id, если в metadata она есть (полезно, когда id — LID). */
  phoneNumber: string | null;
  /** LID-форма id, если есть. */
  lid: string | null;
}

function toParticipant(raw: unknown): Participant | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || r.id === '') return null;
  // v7 возвращает админство в двух формах: admin-строкой и булевыми isAdmin/isSuperAdmin.
  const admin: Participant['admin'] =
    r.admin === 'admin' || r.admin === 'superadmin'
      ? r.admin
      : r.isSuperAdmin === true
        ? 'superadmin'
        : r.isAdmin === true
          ? 'admin'
          : null;
  const phoneNumber = typeof r.phoneNumber === 'string' && r.phoneNumber !== '' ? r.phoneNumber : null;
  const lid = typeof r.lid === 'string' && r.lid !== '' ? r.lid : null;
  return { id: r.id, admin, phoneNumber, lid };
}

function parseParticipants(meta: unknown): Participant[] {
  const rawList = (meta as { participants?: unknown } | null)?.participants;
  if (!Array.isArray(rawList)) return [];
  return rawList.map(toParticipant).filter((p): p is Participant => p !== null);
}

export interface RolesDeps {
  /** Обычно (j) => sock.groupMetadata(j). */
  fetchMetadata: (chatJid: string) => Promise<unknown>;
  identity: BotIdentity;
  logger: Logger;
  /** Разделяемый кэш метаданных (тот же объект подключён к сокету через cachedGroupMetadata). */
  cache: GroupMetadataCache;
  /** Если передан — матчинг по LID-алиасам и сбор пар lid↔pn из метаданных. */
  lidMappings?: LidResolver;
}

/**
 * Роли участников группы поверх кэша метаданных (groupMetadata — дорогой запрос).
 * При ошибке запроса отдаём протухший кэш, а без него — «не админ» (безопасное
 * умолчание: лучше пропустить нарушение, чем наказать админа из-за глюка сети).
 */
export class BaileysChatRoles implements ChatRoles {
  constructor(private readonly deps: RolesDeps) {}

  /** Сброс кэша (например, при изменении состава группы). */
  invalidate(chatJid?: string): void {
    this.deps.cache.invalidate(chatJid);
  }

  private async participants(chatJid: string): Promise<Participant[]> {
    const fresh = this.deps.cache.getFresh(chatJid);
    if (fresh !== undefined) return parseParticipants(fresh);
    if (this.deps.cache.recentlyFailed(chatJid)) return this.staleParticipants(chatJid);

    try {
      const meta = await this.deps.fetchMetadata(chatJid);
      this.deps.cache.set(chatJid, meta);
      const list = parseParticipants(meta);
      this.harvestMappings(list);
      return list;
    } catch (err) {
      this.deps.logger.warn({ err, chat: chatJid }, 'groupMetadata failed');
      // Неудачу помечаем отдельно, а не пустым списком участников: тот же кэш читает
      // Baileys и разослал бы сообщение «никому».
      this.deps.cache.noteFailure(chatJid);
      return this.staleParticipants(chatJid);
    }
  }

  /** Протухший кэш лучше, чем ничего; без него — «никто не админ». */
  private staleParticipants(chatJid: string): Participant[] {
    const stale = this.deps.cache.getStale(chatJid);
    return stale !== undefined ? parseParticipants(stale) : [];
  }

  /** Пары lid↔pn из метаданных группы складываем в резолвер. */
  private harvestMappings(list: Participant[]): void {
    const repo = this.deps.lidMappings;
    if (!repo) return;
    for (const p of list) {
      if (p.lid && p.phoneNumber) repo.upsert(p.lid, p.phoneNumber);
      if (isLidJid(p.id) && p.phoneNumber) repo.upsert(p.id, p.phoneNumber);
      if (p.lid && isPnJid(p.id)) repo.upsert(p.lid, p.id);
    }
  }

  /** Совпадение участника с JID: по id, PN-форме или LID-форме. */
  private matches(p: Participant, jid: string): boolean {
    return (
      jidMatch(p.id, jid) ||
      (p.phoneNumber !== null && jidMatch(p.phoneNumber, jid)) ||
      (p.lid !== null && jidMatch(p.lid, jid))
    );
  }

  async isGroupAdmin(chatJid: string, userJid: string): Promise<boolean> {
    const list = await this.participants(chatJid);
    const candidates = this.deps.lidMappings?.aliases(userJid) ?? [userJid];
    return list.some((p) => p.admin !== null && candidates.some((c) => this.matches(p, c)));
  }

  async isBotAdmin(chatJid: string): Promise<boolean> {
    const list = await this.participants(chatJid);
    return list.some(
      (p) =>
        p.admin !== null &&
        (this.deps.identity.isSelf(p.id) ||
          (p.phoneNumber !== null && this.deps.identity.isSelf(p.phoneNumber)) ||
          (p.lid !== null && this.deps.identity.isSelf(p.lid))),
    );
  }
}
