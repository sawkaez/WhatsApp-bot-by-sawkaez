import { pino } from 'pino';
import { config } from './config.js';
export const logger = pino({
    level: config.logLevel,
    transport: config.logPretty
        ? {
            target: 'pino-pretty',
            options: {
                colorize: true,
                translateTime: 'SYS:HH:MM:ss',
                ignore: 'pid,hostname',
            },
        }
        : undefined,
});
//# sourceMappingURL=logger.js.map