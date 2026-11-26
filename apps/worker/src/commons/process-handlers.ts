import type { Logger } from 'pino';

/**
 * Last-resort handlers: an unhandled rejection is logged, an uncaught exception is logged and
 * the process exits so the orchestrator restarts it from a clean state.
 */
export function installProcessHandlers(logger: Logger): void {
  try {
    process.on('unhandledRejection', (reason) => {
      logger.error({ err: reason instanceof Error ? reason.message : String(reason) }, 'unhandled promise rejection');
    });
    process.on('uncaughtException', (err) => {
      logger.fatal({ err: err.message, stack: err.stack }, 'uncaught exception; exiting');
      process.exit(1);
    });
  } catch (err: any) {
    logger.error({ err: err?.message }, 'installing process handlers failed');
  }
}
