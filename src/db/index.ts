import type { DB } from './connection.js';
import { createDb } from './connection.js';
import { ChatsRepo } from './repositories/chats.js';
import { WarnsRepo } from './repositories/warns.js';
import { WhitelistRepo } from './repositories/whitelist.js';
import { BadwordsRepo } from './repositories/badwords.js';
import { StatsRepo } from './repositories/stats.js';
import { MutesRepo } from './repositories/mutes.js';
import { LidMappingsRepo } from './repositories/lidMappings.js';
import { AdminLogRepo } from './repositories/adminLog.js';
import { AnnouncementsRepo } from './repositories/announcements.js';
import { MessageLogRepo } from './repositories/messageLog.js';
import { FaqRepo } from './repositories/faq.js';
import type { EventBus } from './events.js';

export interface Repos {
  chats: ChatsRepo;
  warns: WarnsRepo;
  whitelist: WhitelistRepo;
  badwords: BadwordsRepo;
  stats: StatsRepo;
  mutes: MutesRepo;
  lidMappings: LidMappingsRepo;
  adminLog: AdminLogRepo;
  announcements: AnnouncementsRepo;
  faq: FaqRepo;
  messageLog: MessageLogRepo;
}

export function createRepos(db: DB, bus?: EventBus): Repos {
  const lidMappings = new LidMappingsRepo(db);
  return {
    chats: new ChatsRepo(db),
    warns: new WarnsRepo(db, (jid) => lidMappings.aliases(jid)),
    whitelist: new WhitelistRepo(db),
    badwords: new BadwordsRepo(db),
    stats: new StatsRepo(db),
    mutes: new MutesRepo(db),
    lidMappings,
    adminLog: new AdminLogRepo(db, bus),
    announcements: new AnnouncementsRepo(db),
    faq: new FaqRepo(db),
    messageLog: new MessageLogRepo(db),
  };
}

export { createDb };
export type { DB };
