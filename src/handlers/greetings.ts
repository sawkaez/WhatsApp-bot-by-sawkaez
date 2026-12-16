import type { Logger } from 'pino';
import type { Repos } from '../db/index.js';
import type { BotIdentity, GroupGateway } from '../ports.js';
import { mentionTag } from '../utils.js';

export interface GreetingsDeps {
  repos: Repos;
  gateway: GroupGateway;
  identity: BotIdentity;
  logger: Logger;
}

/** Приветствие новых участников группы (событие group-participants.update, action=add). */
export class GreetingsHandler {
  constructor(private readonly deps: GreetingsDeps) {}

  async handleJoins(chatJid: string, joinedJids: string[]): Promise<void> {
    const settings = this.deps.repos.chats.get(chatJid);
    if (!settings.welcomeEnabled) return;

    const targets = joinedJids.filter((j) => !this.deps.identity.isSelf(j));
    if (targets.length === 0) return;

    const tags = targets.map(mentionTag).join(' ');
    const text = settings.welcomeText.split('{user}').join(tags);
    try {
      await this.deps.gateway.sendText(chatJid, text, targets);
      this.deps.logger.info({ chat: chatJid, joined: targets.length }, 'welcome sent');
    } catch (err) {
      this.deps.logger.warn({ err, chat: chatJid }, 'failed to send welcome');
    }
  }
}
