import { apiClient, type PaginatedEnvelope } from './apiClient';

export interface DiscoveryTalentSummary {
  id: string;
  slug: string;
  displayName: string;
  headline: string | null;
  bio: string | null;
  profileImageUrl?: string | null;
  coverImageUrl?: string | null;
  completedBookingsCount?: number;
  verificationStatus: string;
  socialLinks: Record<string, string>;
}

export interface CustomerProfile {
  id: string;
  profile_type?: string;
  profileType?: string;
  display_name?: string;
  displayName?: string;
  is_default?: boolean;
  isDefault?: boolean;
}

export interface PaymentOrder {
  paymentId: string;
  providerName: string;
  providerOrderId: string;
  status: string;
  amountMinor: number;
  currency: string;
  clientPayload?: Record<string, unknown>;
}

export interface BookingStatusHistoryItem {
  id: string;
  booking_id: string;
  from_status: string | null;
  to_status: string;
  actor_user_id: string | null;
  actor_type: string;
  reason: string | null;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export interface BookingRecord {
  id: string;
  bookingReference: string;
  customerProfileId: string;
  talentProfileId: string;
  talentAccountId: string;
  offeringId: string;
  serviceCode: string;
  quoteId: string | null;
  bookingStatus: string;
  canonicalState: string;
  awaitingPaymentAfterAccept?: boolean;
  flowMode?: 'PAY_FIRST' | 'ACCEPT_FIRST';
  payoutEligibilityStatus: string;
  paymentStatus?: string;
  subtotalAmountMinor: number;
  platformFeeMinor: number;
  taxAmountMinor: number;
  netPayoutMinor?: number;
  commissionPercent?: number;
  gstPercentOnCommission?: number;
  totalAmountMinor: number;
  currency: string;
  paymentConfirmedAt: string | null;
  talentResponseDeadlineAt: string | null;
  scheduledAt?: string | null;
  requestedDate?: string | null;
  requestedSlotStart?: string | null;
  requestedSlotEnd?: string | null;
  talentRespondedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
  updatedAt: string;
  paymentOrder?: PaymentOrder;
  statusHistory?: BookingStatusHistoryItem[];
  messages?: Array<{
    id: string;
    sender: 'patron' | 'star' | 'system';
    author: string;
    timestamp: string;
    text: string;
  }>;
}

export interface CreateShoutoutBookingInput {
  customerProfileId: string;
  talentProfileId: string;
  recipientName: string;
  occasion: string;
  messageContext: string;
  licenseType?: 'personal' | 'commercial';
  commercialBrief?: string;
  expressDelivery?: boolean;
  requestedDate?: string;
  requestedSlotStart?: string;
  requestedSlotEnd?: string;
}

export interface QuoteRecord {
  id: string;
  quoteReference: string;
  customerProfileId: string;
  talentProfileId: string;
  offeringId: string;
  serviceCode: 'social_media_promotion' | 'brand_endorsement' | 'live_appearance_event';
  status: string;
  currentAmountMinor: number | null;
  currency: string;
  brief: Record<string, unknown>;
  expiresAt: string | null;
  createdAt: string;
}

export interface CreateQuoteRequestInput {
  customerProfileId: string;
  talentProfileId: string;
  serviceCode: 'social_media_promotion' | 'brand_endorsement' | 'live_appearance_event';
  proposedAmountMinor?: number;
  currency?: string;
  brief: Record<string, unknown>;
  notes?: string;
}

export async function getBookingFlowConfig(): Promise<{
  bookingFlowMode: 'PAY_FIRST' | 'ACCEPT_FIRST';
}> {
  const res = await apiClient.get<{ bookingFlowMode: 'PAY_FIRST' | 'ACCEPT_FIRST' }>(
    '/api/v1/discovery/booking-config',
    { skipAuth: true },
  );
  return res.data;
}

export async function listDiscoveryTalents(params?: {
  q?: string;
  category?: string;
  page?: number;
  limit?: number;
}): Promise<PaginatedEnvelope<DiscoveryTalentSummary>> {
  const search = new URLSearchParams();
  if (params?.q) search.set('q', params.q);
  if (params?.category && params.category !== 'all') search.set('category', params.category);
  if (params?.page) search.set('page', String(params.page));
  if (params?.limit) search.set('limit', String(params.limit));
  const qs = search.toString();
  const res = await apiClient.get<DiscoveryTalentSummary[]>(
    `/api/v1/discovery/talents${qs ? `?${qs}` : ''}`,
    { skipAuth: true },
  );
  return res as unknown as PaginatedEnvelope<DiscoveryTalentSummary>;
}

export async function ensureCustomerProfile(fallbackDisplayName: string): Promise<string> {
  const listRes = await apiClient.get<{ profiles: CustomerProfile[] }>(
    '/api/v1/customer-profiles',
  );
  const existing = listRes.data.profiles ?? [];
  const preferred = existing.find((p) => p.isDefault || p.is_default) ?? existing[0];
  if (preferred?.id) {
    return preferred.id;
  }

  const created = await apiClient.post<{ profile: CustomerProfile }>(
    '/api/v1/customer-profiles',
    {
      profileType: 'individual',
      displayName: fallbackDisplayName.trim() || 'Patron VIP',
      isDefault: true,
    },
  );
  return created.data.profile.id;
}

export async function createShoutoutBooking(
  input: CreateShoutoutBookingInput,
): Promise<BookingRecord> {
  const idempotencyKey = crypto.randomUUID();
  const res = await apiClient.post<{ booking: BookingRecord }>(
    '/api/v1/bookings',
    {
      customerProfileId: input.customerProfileId,
      talentProfileId: input.talentProfileId,
      serviceCode: 'personal_video_shoutout',
      ...(input.requestedDate ? { requestedDate: input.requestedDate } : {}),
      ...(input.requestedSlotStart ? { requestedSlotStart: input.requestedSlotStart } : {}),
      ...(input.requestedSlotEnd ? { requestedSlotEnd: input.requestedSlotEnd } : {}),
      shoutoutDetails: {
        recipientName: input.recipientName,
        occasion: input.occasion,
        messageContext: input.messageContext,
        licenseType: input.licenseType ?? 'personal',
        ...(input.commercialBrief ? { commercialBrief: input.commercialBrief } : {}),
        expressDelivery: Boolean(input.expressDelivery),
      },
    },
    {
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
    },
  );
  return res.data.booking;
}

export async function createQuoteRequest(
  input: CreateQuoteRequestInput,
): Promise<QuoteRecord> {
  const res = await apiClient.post<{ quote: QuoteRecord }>('/api/v1/quotes', {
    customerProfileId: input.customerProfileId,
    talentProfileId: input.talentProfileId,
    serviceCode: input.serviceCode,
    ...(input.proposedAmountMinor ? { proposedAmountMinor: input.proposedAmountMinor } : {}),
    currency: input.currency ?? 'INR',
    brief: input.brief,
    ...(input.notes ? { notes: input.notes } : {}),
  });
  return res.data.quote;
}

export async function listMyQuotes(): Promise<QuoteRecord[]> {
  const res = await apiClient.get<{ quotes: QuoteRecord[] }>('/api/v1/quotes');
  return res.data.quotes;
}

export async function initiatePayment(bookingId: string): Promise<PaymentOrder> {
  const idempotencyKey = crypto.randomUUID();
  const res = await apiClient.post<{ created: boolean; paymentOrder: PaymentOrder }>(
    '/api/v1/payments/initiate',
    { bookingId },
    {
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
    },
  );
  return res.data.paymentOrder;
}

export async function triggerMockPaymentCapturedWebhook(order: {
  orderId: string;
  amountMinor: number;
  currency: string;
}): Promise<{ outcome: string; eventId?: string; eventType?: string }> {
  const res = await fetch('/api/mock-webhook', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(order),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `Mock webhook failed with status ${res.status}`);
  }

  const json = (await res.json()) as {
    success: boolean;
    data?: { outcome: string; eventId?: string; eventType?: string };
    error?: { message: string };
  };

  if (!json.success || !json.data) {
    throw new Error(json.error?.message || 'Mock webhook returned unsuccessful response');
  }

  return json.data;
}

export async function listMyBookings(): Promise<BookingRecord[]> {
  const res = await apiClient.get<{ bookings: BookingRecord[] }>('/api/v1/bookings');
  return res.data.bookings;
}

export async function getBookingById(bookingId: string): Promise<BookingRecord> {
  const res = await apiClient.get<{ booking: BookingRecord }>(
    `/api/v1/bookings/${encodeURIComponent(bookingId)}`,
  );
  return res.data.booking;
}

export async function cancelMyBooking(
  bookingId: string,
  reason = 'Cancelled by customer',
): Promise<BookingRecord> {
  const res = await apiClient.post<{ booking: BookingRecord }>(
    `/api/v1/bookings/${encodeURIComponent(bookingId)}/cancel`,
    { reason },
  );
  return res.data.booking;
}
