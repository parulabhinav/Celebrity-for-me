import { logger } from '../../shared/logger/index.js';
import type {
  EmailNotificationPayload,
  NotificationProvider,
} from './notificationProvider.port.js';

export class LogNotificationProvider implements NotificationProvider {
  public readonly providerName = 'log';

  public async sendEmail(input: EmailNotificationPayload): Promise<void> {
    logger.info(
      {
        provider: this.providerName,
        to: input.to,
        subject: input.subject,
        eventType: input.eventType,
        body: input.body,
      },
      'Notification email logged (Phase 7 LogProvider)',
    );
  }
}

export const emailNotificationProvider: NotificationProvider = new LogNotificationProvider();
