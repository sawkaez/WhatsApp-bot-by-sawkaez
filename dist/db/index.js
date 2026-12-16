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
import { FaqRepo } from './repositories/faq.js';
export function createRepos(db, bus) {
    return {
        chats: new ChatsRepo(db),
        warns: new WarnsRepo(db),
        whitelist: new WhitelistRepo(db),
        badwords: new BadwordsRepo(db),
        stats: new StatsRepo(db),
        mutes: new MutesRepo(db),
        lidMappings: new LidMappingsRepo(db),
        adminLog: new AdminLogRepo(db, bus),
        announcements: new AnnouncementsRepo(db),
        faq: new FaqRepo(db),
    };
}
export { createDb };
//# sourceMappingURL=index.js.map