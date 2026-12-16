import { beforeEach, describe, expect, it } from 'vitest';
import { createDb, createRepos, type Repos } from '../src/db/index.js';
import { BaileysIdentity } from '../src/wa/identity.js';
import { GroupMetadataCache } from '../src/wa/metadataCache.js';
import { BaileysChatRoles } from '../src/wa/roles.js';
import { silentLogger } from './fakes.js';

const LID = '1029384756@lid';
const PN = '79001234567@s.whatsapp.net';
const CHAT = '12345@g.us';

let repos: Repos;

beforeEach(() => {
  repos = createRepos(createDb(':memory:'));
});

describe('LidMappingsRepo', () => {
  it('upsert + прямой и обратный резолв', () => {
    repos.lidMappings.upsert(LID, PN);
    expect(repos.lidMappings.pnFor(LID)).toBe(PN);
    expect(repos.lidMappings.lidFor(PN)).toBe(LID);
  });

  it('повторный upsert перезаписывает pn', () => {
    repos.lidMappings.upsert(LID, PN);
    repos.lidMappings.upsert(LID, '79999999999@s.whatsapp.net');
    expect(repos.lidMappings.pnFor(LID)).toBe('79999999999@s.whatsapp.net');
  });

  it('неизвестные ключи — null', () => {
    expect(repos.lidMappings.pnFor('unknown@lid')).toBeNull();
    expect(repos.lidMappings.lidFor('unknown@s.whatsapp.net')).toBeNull();
  });

  it('пустые строки не записываются', () => {
    repos.lidMappings.upsert('', PN);
    repos.lidMappings.upsert(LID, '');
    expect(repos.lidMappings.pnFor(LID)).toBeNull();
  });

  it('aliases возвращает все известные формы', () => {
    repos.lidMappings.upsert(LID, PN);
    expect(new Set(repos.lidMappings.aliases(LID))).toEqual(new Set([LID, PN]));
    expect(new Set(repos.lidMappings.aliases(PN))).toEqual(new Set([PN, LID]));
    expect(repos.lidMappings.aliases('unknown@lid')).toEqual(['unknown@lid']);
  });
});

describe('BaileysIdentity с резолвером', () => {
  it('узнаёт себя по LID, зная только PN, через маппинг', () => {
    repos.lidMappings.upsert(LID, PN);
    const id = new BaileysIdentity({ id: PN }, repos.lidMappings);
    expect(id.isSelf(LID)).toBe(true);
    expect(id.isSelf(PN)).toBe(true);
    expect(id.isSelf('79000000000@s.whatsapp.net')).toBe(false);
  });

  it('без резолвера LID-форма не узнаётся (как раньше)', () => {
    const id = new BaileysIdentity({ id: PN });
    expect(id.isSelf(LID)).toBe(false);
  });
});

describe('BaileysChatRoles с резолвером', () => {
  it('матчит админа, чей metadata id — LID, а запрос пришёл по PN', async () => {
    repos.lidMappings.upsert(LID, PN);
    const identity = new BaileysIdentity({ id: '77000000000@s.whatsapp.net' }, repos.lidMappings);
    const roles = new BaileysChatRoles({
      fetchMetadata: async () => ({ participants: [{ id: LID, admin: 'admin' }] }),
      identity,
      logger: silentLogger(),
      cache: new GroupMetadataCache(),
      lidMappings: repos.lidMappings,
    });
    await expect(roles.isGroupAdmin(CHAT, PN)).resolves.toBe(true);
  });

  it('harvestMappings: пары lid↔phoneNumber из метаданных попадают в репозиторий', async () => {
    const identity = new BaileysIdentity({ id: '77000000000@s.whatsapp.net' });
    const roles = new BaileysChatRoles({
      fetchMetadata: async () => ({
        participants: [
          { id: '1029384756@lid', admin: null, phoneNumber: '79001234567@s.whatsapp.net' },
          { id: '79001112233@s.whatsapp.net', admin: null, lid: '555666777@lid' },
        ],
      }),
      identity,
      logger: silentLogger(),
      cache: new GroupMetadataCache(),
      lidMappings: repos.lidMappings,
    });
    await roles.isBotAdmin(CHAT);
    expect(repos.lidMappings.pnFor('1029384756@lid')).toBe('79001234567@s.whatsapp.net');
    expect(repos.lidMappings.pnFor('555666777@lid')).toBe('79001112233@s.whatsapp.net');
  });
});
