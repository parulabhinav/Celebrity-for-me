import { apiClient, type PaginatedEnvelope } from './apiClient';

export interface AdminVerificationItem {
  id: string;
  talentAccountId: string;
  legalName: string;
  userEmail: string | null;
  status: 'submitted' | 'under_review' | 'approved' | 'rejected';
  submittedPayload: Record<string, unknown>;
  documentAssetIds: string[];
  reviewNotes: string | null;
  rejectionReason: string | null;
  submittedAt: string;
  reviewedAt: string | null;
}

export interface AdminAuditLogItem {
  id: string;
  actorUserId: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  createdAt: string;
}

export interface AdminAccountItem {
  id: string;
  email: string | null;
  name: string | null;
  accountStatus: string;
  emailVerifiedAt: string | null;
  roles: string[];
  createdAt: string;
}

export interface LedgerEntryItem {
  id: string;
  journalId: string;
  accountCode: string;
  entryType: string;
  debitMinor: number;
  creditMinor: number;
  currency: string;
  description: string;
  createdAt: string;
}

export interface BookingLedgerSummary {
  bookingId: string;
  totalDebitMinor: number;
  totalCreditMinor: number;
  balanced: boolean;
  entries: LedgerEntryItem[];
}

// Deterministic IDs seeded by backend/scripts/seed-demo-data.ts
export const DEMO_SEEDED_BOOKINGS = [
  {
    id: 'b1000001-0000-4000-8000-000000000001',
    reference: 'CFM-DEMO1001',
    label: 'Mahesh Babu (Completed)',
  },
  {
    id: 'b1000002-0000-4000-8000-000000000002',
    reference: 'CFM-DEMO1002',
    label: 'A.R. Rahman (Completed)',
  },
  {
    id: 'b1000003-0000-4000-8000-000000000003',
    reference: 'CFM-DEMO1003',
    label: 'PV Sindhu (Completed)',
  },
  {
    id: 'd1500001-0000-4000-8000-000000000001',
    reference: 'CFM-DISP2025',
    label: 'Keerthy Suresh (Disputed)',
  },
] as const;

export const DEMO_OPEN_DISPUTE = {
  id: 'd1500002-0000-4000-8000-000000000002',
  bookingId: 'd1500001-0000-4000-8000-000000000001',
  bookingReference: 'CFM-DISP2025',
  talentName: 'Keerthy Suresh',
  patronName: 'Srinivas Rao',
  amountMinor: 7500000,
  reasonCode: 'deliverable_mismatch',
  description:
    'Patron requested a specific Malayalam greeting name pronunciation that was missed in the delivered take.',
} as const;

export async function listAdminVerifications(params?: {
  page?: number;
  limit?: number;
  status?: string;
}): Promise<PaginatedEnvelope<AdminVerificationItem>> {
  const search = new URLSearchParams();
  if (params?.page) search.set('page', String(params.page));
  if (params?.limit) search.set('limit', String(params.limit));
  if (params?.status && params.status !== 'all') search.set('status', params.status);
  const qs = search.toString();
  const res = await apiClient.get<AdminVerificationItem[]>(
    `/api/v1/admin/verifications${qs ? `?${qs}` : ''}`,
  );
  return res as unknown as PaginatedEnvelope<AdminVerificationItem>;
}

export async function decideVerification(
  verificationId: string,
  input: { decision: 'approve' | 'reject'; notes?: string; rejectionReason?: string },
) {
  const res = await apiClient.post<{
    verification: {
      id: string;
      talentAccountId: string;
      status: string;
      accountVerificationStatus: string;
    };
  }>(`/api/v1/admin/verifications/${encodeURIComponent(verificationId)}/decision`, input);
  return res.data.verification;
}

export async function resolveAdminDispute(
  disputeId: string,
  input: {
    outcome: 'release_funds' | 'full_refund' | 'partial_refund';
    refundAmountMinor?: number;
    notes: string;
  },
) {
  const res = await apiClient.post<{
    dispute: {
      id: string;
      bookingId: string;
      status: string;
      bookingStatus: string;
      payoutEligibilityStatus: string;
      refund: { refundId: string; amountMinor: number } | null;
    };
  }>(`/api/v1/admin/disputes/${encodeURIComponent(disputeId)}/resolve`, input);
  return res.data.dispute;
}

export async function getBookingLedger(bookingId: string): Promise<BookingLedgerSummary> {
  const res = await apiClient.get<{ ledger: BookingLedgerSummary }>(
    `/api/v1/admin/ledger?bookingId=${encodeURIComponent(bookingId)}`,
  );
  return res.data.ledger;
}

export interface PlatformConfigItem {
  key: string;
  value: unknown;
  description: string | null;
  updatedAt: string;
}

export interface AdminPayoutBankItem {
  id: string;
  talentAccountId: string;
  legalName: string;
  userEmail: string | null;
  accountHolderName: string;
  bankName: string | null;
  ifscCode: string;
  accountNumberLast4: string;
  providerBeneficiaryId: string;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
}

export async function listPlatformConfigs(): Promise<PlatformConfigItem[]> {
  const res = await apiClient.get<{ configs: PlatformConfigItem[] }>('/api/v1/admin/config');
  return res.data.configs;
}

export async function listAdminPayoutBanks(params?: {
  page?: number;
  limit?: number;
  status?: string;
}): Promise<PaginatedEnvelope<AdminPayoutBankItem>> {
  const search = new URLSearchParams();
  if (params?.page) search.set('page', String(params.page));
  if (params?.limit) search.set('limit', String(params.limit));
  if (params?.status && params.status !== 'all') search.set('status', params.status);
  const qs = search.toString();
  const res = await apiClient.get<AdminPayoutBankItem[]>(
    `/api/v1/admin/payout-banks${qs ? `?${qs}` : ''}`,
  );
  return res as unknown as PaginatedEnvelope<AdminPayoutBankItem>;
}

export async function decideAdminPayoutBank(
  bankAccountId: string,
  input: { decision: 'approve' | 'reject'; notes?: string },
): Promise<AdminPayoutBankItem> {
  const res = await apiClient.post<{ bankAccount: AdminPayoutBankItem }>(
    `/api/v1/admin/payout-banks/${encodeURIComponent(bankAccountId)}/decision`,
    input,
  );
  return res.data.bankAccount;
}

export async function updatePlatformConfig(key: string, value: unknown) {
  const res = await apiClient.patch<{
    config: {
      key: string;
      value: unknown;
      updatedByUserId: string | null;
      updatedAt: string;
    };
  }>(`/api/v1/admin/config/${encodeURIComponent(key)}`, { value });
  return res.data.config;
}

export async function listAdminAuditLogs(params?: {
  page?: number;
  limit?: number;
}): Promise<PaginatedEnvelope<AdminAuditLogItem>> {
  const search = new URLSearchParams();
  if (params?.page) search.set('page', String(params.page));
  if (params?.limit) search.set('limit', String(params.limit));
  const qs = search.toString();
  const res = await apiClient.get<AdminAuditLogItem[]>(
    `/api/v1/admin/audit-logs${qs ? `?${qs}` : ''}`,
  );
  return res as unknown as PaginatedEnvelope<AdminAuditLogItem>;
}

export async function listAdminAccounts(params?: {
  page?: number;
  limit?: number;
}): Promise<PaginatedEnvelope<AdminAccountItem>> {
  const search = new URLSearchParams();
  if (params?.page) search.set('page', String(params.page));
  if (params?.limit) search.set('limit', String(params.limit));
  const qs = search.toString();
  const res = await apiClient.get<AdminAccountItem[]>(
    `/api/v1/admin/accounts${qs ? `?${qs}` : ''}`,
  );
  return res as unknown as PaginatedEnvelope<AdminAccountItem>;
}
