import type { Logger } from 'pino';
import type { AnnouncementEngine } from '../announcements/engine.js';
import type { AppConfig } from '../config.js';
import type { Repos } from '../db/index.js';
import type { FaqHandler } from '../handlers/faq.js';
import type { ChatCleaner } from '../handlers/chatCleaner.js';
import type { MuteScheduler } from '../middlewares/muteScheduler.js';
import type { BotIdentity, ChatRoles, GroupGateway, InboundMessage } from '../ports.js';
import type { WarnService } from '../handlers/warnService.js';
import type { ParsedCommand } from './args.js';

export interface CommandContext {
  msg: InboundMessage;
  chatJid: string;
  senderJid: string;
  isGroup: boolean;
  parsed: ParsedCommand;
  /** Исходное сообщение (WAMessage) — для mentions/quoted. Типизируется в адаптере. */
  raw: unknown;
}

export interface CommandDeps {
  repos: Repos;
  gateway: GroupGateway;
  roles: ChatRoles;
  identity: BotIdentity;
  config: AppConfig;
  warns: WarnService;
  mutes: MuteScheduler;
  cleaner: ChatCleaner;
  announcements: AnnouncementEngine;
  faq: FaqHandler;
  logger: Logger;
  /** Текст справки (собирается роутером). */
  helpText: string;
}

export interface Command {
  name: string;
  description: string;
  /** Только в группах. */
  groupOnly: boolean;
  /** Только админам группы. */
  adminOnly: boolean;
  /** Только владельцу бота (BOT_OWNER): действие выходит за пределы одной группы. */
  ownerOnly?: boolean;
  /** Бот должен быть админом группы, иначе команда отклоняется с пояснением. */
  needsBotAdmin: boolean;
  /** Вернуть текст ответа (роутер отправит его) или выполнить действия самому. */
  run(ctx: CommandContext, deps: CommandDeps): Promise<string | null>;
}
