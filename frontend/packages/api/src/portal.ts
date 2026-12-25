import { apiClient, getApiBaseUrl, getStoredTokens } from './apiClient';
import type { NextWeekWindow } from './availabilityCalendar';
import type { BookingRecord } from './bookings';

export interface TalentAccount {
  id: string;
  userId: string;
  legalName: string;
  verificationStatus: string;
  payoutAccountStatus: string;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AccessibleTalentProfile {
  id: string;
  talentAccountId: string;
  slug: string;
  displayName: string;
  bio: string | null;
  headline: string | null;
  isPrimary: boolean;
  isDiscoverable: boolean;
  profileImageAssetId?: string | null;
  coverImageAssetId?: string | null;
  profileImageUrl?: string | null;
  coverImageUrl?: string | null;
  socialLinks: Record<string, string>;
  verificationStatus: string;
  accessRole: 'owner' | 'manager';
  createdAt: string;
  updatedAt: string;
}

export interface PortfolioItemRecord {
  id: string;
  talentProfileId: string;
  mediaAssetId: string;
  imageUrl: string | null;
  title: string | null;
  description: string | null;
  eventDate: string | null;
  location: string | null;
  eventType: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface CanonicalService {
  id: string;
  code: string;
  name: string;
  pricingMode: 'fixed' | 'quote';
  isActive: boolean;
}

export interface AvailabilityRule {
  id: string;
  dayOfWeek: number;
  specificDate?: string | null;
  startTimeLocal: string;
  endTimeLocal: string;
  timezone: string;
  slotDurationMinutes: number;
  appearanceType: 'online' | 'offline';
  location?: string | null;
  isPublished?: boolean;
}

export interface AvailabilityBlock {
  id: string;
  blockType: string;
  startAt: string;
  endAt: string;
  reason?: string | null;
}

export interface PublicTimeSlot {
  ruleId: string;
  dateIso: string;
  startTimeLocal: string;
  endTimeLocal: string;
  label: string;
  timezone: string;
  durationMinutes: number;
  appearanceType: 'online' | 'offline';
  location: string | null;
}

export interface PublicDateAvailability {
  dateIso: string;
  isBlocked: boolean;
  reason: string | null;
  slots: PublicTimeSlot[];
}

export interface PublicTalentAvailabilityResponse {
  talentProfileId: string;
  nextWeekWindow: NextWeekWindow;
  published: boolean;
  emptyReason: string | null;
  dates: PublicDateAvailability[];
  requestedDate?: PublicDateAvailability;
  rules: AvailabilityRule[];
  blocks: AvailabilityBlock[];
}

export interface PortalTalentAvailabilityResponse {
  talentProfileId: string;
  nextWeekWindow: NextWeekWindow;
  published: boolean;
  publishedAt: string | null;
  rules: AvailabilityRule[];
  blocks: AvailabilityBlock[];
  dates: PublicDateAvailability[];
}

export interface PayoutBankAccount {
  id: string;
  accountHolderName: string;
  bankName?: string | null;
  ifscCode: string;
  accountNumberLast4: string;
  verificationStatus: string;
  isPrimary: boolean;
  createdAt: string;
}

export interface TalentManagerRecord {
  id: string;
  talentAccountId: string;
  talentProfileId: string | null;
  managerUserId: string;
  managerName?: string | null;
  managerEmail: string | null;
  createdNewUser?: boolean;
  status: string;
  permissions: string[];
  createdAt: string;
}

export const DELEGABLE_MANAGER_PERMISSIONS = [
  { code: 'talent_profile:update_permitted', label: 'Edit Bio, Headline & Social Links' },
  { code: 'talent_offering:manage', label: 'Manage Service Offerings & Pricing' },
  { code: 'talent_availability:manage', label: 'Manage Availability Rules & Blackouts' },
  { code: 'quote:respond_and_negotiate', label: 'Respond & Negotiate Brand Quotes' },
  { code: 'booking:read_own_scoped', label: 'View Scoped Bookings' },
  { code: 'booking:accept_reject', label: 'Accept or Reject Pending Bookings' },
  { code: 'booking:communicate', label: 'Send Live Consultation Messages' },
  { code: 'booking:upload_deliverable', label: 'Submit Booking Deliverables' },
  { code: 'booking:change_order_propose', label: 'Propose / Respond to Change Orders' },
  { code: 'dispute:open_and_submit_evidence', label: 'Open Disputes & Submit Evidence' },
] as const;

export async function initTalentAccount(legalName: string): Promise<TalentAccount> {
  const res = await apiClient.post<{ account: TalentAccount }>('/api/v1/talent/account', {
    legalName,
  });
  return res.data.account;
}

export async function getOwnTalentAccount(): Promise<TalentAccount> {
  const res = await apiClient.get<{ account: TalentAccount }>('/api/v1/talent/account');
  return res.data.account;
}

export async function submitTalentVerification(input: {
  submittedPayload: Record<string, unknown>;
  documentAssetIds?: string[];
}) {
  const res = await apiClient.post<{
    verification: { id: string; talentAccountId: string; status: string; submittedAt: string };
  }>('/api/v1/talent/verifications', {
    submittedPayload: input.submittedPayload,
    documentAssetIds: input.documentAssetIds ?? [],
  });
  return res.data.verification;
}

export async function listAccessibleTalentProfiles(): Promise<AccessibleTalentProfile[]> {
  const res = await apiClient.get<{ profiles: AccessibleTalentProfile[] }>(
    '/api/v1/talent/profiles',
  );
  return res.data.profiles;
}

export async function createTalentProfile(input: {
  displayName: string;
  headline?: string;
  bio?: string;
  isPrimary?: boolean;
  isDiscoverable?: boolean;
  socialLinks?: Record<string, string>;
}) {
  const res = await apiClient.post<{ profile: AccessibleTalentProfile }>(
    '/api/v1/talent/profiles',
    input,
  );
  return res.data.profile;
}

export async function updateTalentProfile(
  profileId: string,
  input: {
    displayName?: string;
    bio?: string | null;
    headline?: string | null;
    isPrimary?: boolean;
    isDiscoverable?: boolean;
    profileImageAssetId?: string | null;
    coverImageAssetId?: string | null;
    socialLinks?: Record<string, string>;
  },
) {
  const res = await apiClient.patch<{ profile: AccessibleTalentProfile }>(
    `/api/v1/talent/profiles/${encodeURIComponent(profileId)}`,
    input,
  );
  return res.data.profile;
}

export async function uploadMediaAssetFile(
  purpose:
    | 'profile_avatar'
    | 'profile_cover'
    | 'portfolio'
    | 'kyc_document'
    | 'shoutout_deliverable',
  file: File,
): Promise<{
  id: string;
  storageProvider: string;
  storageKey: string;
}> {
  const initRes = await apiClient.post<{
    media: { id: string; storageProvider: string; storageKey: string };
    proxyUploadPath: string;
  }>('/api/v1/media/upload-init', {
    purpose,
    mimeType: file.type || 'image/jpeg',
    sizeBytes: file.size,
    fileName: file.name,
  });

  const mediaId = initRes.data.media.id;
  const { accessToken } = getStoredTokens();
  const baseUrl = getApiBaseUrl();

  const uploadRes = await fetch(`${baseUrl}/api/v1/media/${encodeURIComponent(mediaId)}/upload`, {
    method: 'PUT',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: file,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(errText || `Upload failed with status ${uploadRes.status}`);
  }

  const completeRes = await apiClient.post<{
    media: { id: string; storageProvider: string; storageKey: string };
  }>(`/api/v1/media/${encodeURIComponent(mediaId)}/complete`, {});

  return completeRes.data.media;
}

export async function listTalentPortfolio(profileId: string): Promise<PortfolioItemRecord[]> {
  const res = await apiClient.get<{ items: PortfolioItemRecord[] }>(
    `/api/v1/talent/profiles/${encodeURIComponent(profileId)}/portfolio`,
  );
  return res.data.items;
}

export async function addTalentPortfolioItem(
  profileId: string,
  input: {
    mediaAssetId: string;
    title: string;
    description?: string;
    eventDate?: string;
    location?: string;
    eventType?: string;
  },
): Promise<PortfolioItemRecord> {
  const res = await apiClient.post<{ item: PortfolioItemRecord }>(
    `/api/v1/talent/profiles/${encodeURIComponent(profileId)}/portfolio`,
    input,
  );
  return res.data.item;
}

export async function deleteTalentPortfolioItem(profileId: string, itemId: string): Promise<void> {
  await apiClient.delete(
    `/api/v1/talent/profiles/${encodeURIComponent(profileId)}/portfolio/${encodeURIComponent(itemId)}`,
  );
}

export async function listCanonicalServices(): Promise<CanonicalService[]> {
  const res = await apiClient.get<{ services: CanonicalService[] }>('/api/v1/services', {
    skipAuth: true,
  });
  return res.data.services;
}

export async function upsertTalentOffering(
  profileId: string,
  input: {
    serviceCode: string;
    isEnabled: boolean;
    description?: string;
    defaultDeliveryHours?: number;
    expressEnabled?: boolean;
    expressDeliveryHours?: number;
    commercialLicenseEnabled?: boolean;
    configJson?: Record<string, unknown>;
    pricingTiers: Array<{ tierType: string; amountMinor: number; currency: string }>;
  },
) {
  const res = await apiClient.post<{ offering: unknown }>(
    `/api/v1/talent/profiles/${encodeURIComponent(profileId)}/offerings`,
    input,
  );
  return res.data.offering;
}

export async function getPublicTalentAvailability(
  profileId: string,
  dateIso?: string,
): Promise<PublicTalentAvailabilityResponse> {
  const qs = dateIso ? `?date=${encodeURIComponent(dateIso)}` : '';
  const res = await apiClient.get<PublicTalentAvailabilityResponse>(
    `/api/v1/discovery/talents/${encodeURIComponent(profileId)}/availability${qs}`,
    {
      skipAuth: true,
    },
  );
  return res.data;
}

export async function getPortalTalentAvailability(
  profileId: string,
): Promise<PortalTalentAvailabilityResponse> {
  const res = await apiClient.get<PortalTalentAvailabilityResponse>(
    `/api/v1/talent/profiles/${encodeURIComponent(profileId)}/availability`,
  );
  return res.data;
}

export async function publishNextWeekAvailability(
  profileId: string,
  input?: {
    weekStartDate?: string;
    rules?: Array<{
      dayOfWeek?: number;
      specificDate?: string;
      startTimeLocal: string;
      endTimeLocal: string;
      timezone: string;
      slotDurationMinutes?: number;
      appearanceType?: 'online' | 'offline';
      location?: string;
      isActive?: boolean;
    }>;
  },
): Promise<PortalTalentAvailabilityResponse> {
  const res = await apiClient.post<PortalTalentAvailabilityResponse>(
    `/api/v1/talent/profiles/${encodeURIComponent(profileId)}/availability/publish-week`,
    input ?? {},
  );
  return res.data;
}

export async function addAvailabilityRule(
  profileId: string,
  input: {
    dayOfWeek?: number;
    specificDate?: string;
    startTimeLocal: string;
    endTimeLocal: string;
    timezone: string;
    slotDurationMinutes?: number;
    appearanceType?: 'online' | 'offline';
    location?: string;
    isActive?: boolean;
    isPublished?: boolean;
  },
) {
  const res = await apiClient.post<{ rule: AvailabilityRule }>(
    `/api/v1/talent/profiles/${encodeURIComponent(profileId)}/availability/rules`,
    input,
  );
  return res.data.rule;
}

export async function deleteAvailabilityRule(profileId: string, ruleId: string): Promise<void> {
  await apiClient.delete(
    `/api/v1/talent/profiles/${encodeURIComponent(profileId)}/availability/rules/${encodeURIComponent(ruleId)}`,
  );
}

export async function addAvailabilityBlock(
  profileId: string,
  input: { startAt: string; endAt: string; reason?: string },
) {
  const res = await apiClient.post<{ block: AvailabilityBlock }>(
    `/api/v1/talent/profiles/${encodeURIComponent(profileId)}/availability/blocks`,
    input,
  );
  return res.data.block;
}

export async function deleteAvailabilityBlock(profileId: string, blockId: string): Promise<void> {
  await apiClient.delete(
    `/api/v1/talent/profiles/${encodeURIComponent(profileId)}/availability/blocks/${encodeURIComponent(blockId)}`,
  );
}

export async function acceptTalentBooking(bookingId: string): Promise<BookingRecord> {
  const res = await apiClient.post<{ booking: BookingRecord }>(
    `/api/v1/bookings/${encodeURIComponent(bookingId)}/accept`,
  );
  return res.data.booking;
}

export async function rejectTalentBooking(
  bookingId: string,
  reason?: string,
): Promise<BookingRecord> {
  const res = await apiClient.post<{ booking: BookingRecord }>(
    `/api/v1/bookings/${encodeURIComponent(bookingId)}/reject`,
    reason ? { reason } : {},
  );
  return res.data.booking;
}

export async function completeTalentBooking(
  bookingId: string,
  notes?: string,
): Promise<BookingRecord> {
  const res = await apiClient.post<{ booking: BookingRecord }>(
    `/api/v1/bookings/${encodeURIComponent(bookingId)}/complete`,
    notes ? { notes } : {},
  );
  return res.data.booking;
}

export async function deliverTalentBooking(
  bookingId: string,
  input: {
    deliverableType:
      | 'video_shoutout'
      | 'social_post_evidence'
      | 'endorsement_asset'
      | 'event_attendance_confirmation';
    externalUrl?: string;
    notes?: string;
  },
): Promise<BookingRecord> {
  const res = await apiClient.post<{ booking: BookingRecord }>(
    `/api/v1/bookings/${encodeURIComponent(bookingId)}/deliver`,
    input,
  );
  return res.data.booking;
}

export async function listPayoutBankAccounts(): Promise<PayoutBankAccount[]> {
  const res = await apiClient.get<{ bankAccounts: PayoutBankAccount[] }>(
    '/api/v1/talent/payout-bank-accounts',
  );
  return res.data.bankAccounts;
}

export async function createPayoutBankAccount(input: {
  accountHolderName: string;
  bankName?: string;
  ifscCode: string;
  accountNumber: string;
  isPrimary?: boolean;
}): Promise<PayoutBankAccount> {
  const res = await apiClient.post<{ bankAccount: PayoutBankAccount }>(
    '/api/v1/talent/payout-bank-accounts',
    input,
  );
  return res.data.bankAccount;
}

export async function setPrimaryPayoutBankAccount(id: string): Promise<PayoutBankAccount> {
  const res = await apiClient.patch<{ bankAccount: PayoutBankAccount }>(
    `/api/v1/talent/payout-bank-accounts/${encodeURIComponent(id)}/primary`,
  );
  return res.data.bankAccount;
}

export async function listTalentManagers(): Promise<TalentManagerRecord[]> {
  const res = await apiClient.get<{ managers: TalentManagerRecord[] }>(
    '/api/v1/talent/managers',
  );
  return res.data.managers;
}

export async function inviteTalentManager(input: {
  name?: string;
  email: string;
  password?: string;
  talentProfileId?: string;
  permissions: string[];
}): Promise<TalentManagerRecord> {
  const res = await apiClient.post<{ manager: TalentManagerRecord }>(
    '/api/v1/talent/managers',
    input,
  );
  return res.data.manager;
}

export async function revokeTalentManager(managerId: string) {
  const res = await apiClient.delete<{ revoked: boolean; id: string }>(
    `/api/v1/talent/managers/${encodeURIComponent(managerId)}`,
  );
  return res.data;
}
