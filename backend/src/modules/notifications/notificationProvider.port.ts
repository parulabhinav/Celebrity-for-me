export interface EmailNotificationPayload {
  to: string;
  subject: string;
  body: string;
  eventType: string;
  payload?: Record<string, unknown>;
}

export interface NotificationProvider {
  readonly providerName: string;
  sendEmail(input: EmailNotificationPayload): Promise<void>;
}
