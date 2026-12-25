export type CanonicalServiceCode =
  | 'personal_video_shoutout'
  | 'social_media_promotion'
  | 'brand_endorsement'
  | 'live_appearance_event';

export interface CanonicalServiceMeta {
  code: CanonicalServiceCode;
  title: string;
  shortTitle: string;
  icon: string;
  pricingMode: 'fixed' | 'quote';
  badgeLabel: string;
}

export const CANONICAL_SERVICE_ORDER: CanonicalServiceMeta[] = [
  {
    code: 'personal_video_shoutout',
    title: 'Personal Video Shoutout',
    shortTitle: 'Video Shoutout',
    icon: 'videocam',
    pricingMode: 'fixed',
    badgeLabel: 'Fixed Price',
  },
  {
    code: 'social_media_promotion',
    title: 'Social Media Promotion',
    shortTitle: 'Social Promo',
    icon: 'campaign',
    pricingMode: 'quote',
    badgeLabel: 'Quote Required',
  },
  {
    code: 'brand_endorsement',
    title: 'Brand Endorsement',
    shortTitle: 'Brand Endorsement',
    icon: 'workspace_premium',
    pricingMode: 'quote',
    badgeLabel: 'Quote Required',
  },
  {
    code: 'live_appearance_event',
    title: 'Live Appearance & Event',
    shortTitle: 'Live Event',
    icon: 'event',
    pricingMode: 'quote',
    badgeLabel: 'Quote Required',
  },
];

export interface TalentEngagement {
  icon: string;
  label: string;
}

export interface TalentSlot {
  time24: string;
  label: string;
  status: 'available' | 'optimal' | 'last_call' | 'reserved';
  statusLabel: string;
}

export interface TalentPortfolioItem {
  id: string;
  mediaAssetId: string;
  imageUrl: string | null;
  title: string | null;
  description: string | null;
  eventDate: string | null;
  location: string | null;
  eventType: string | null;
}

export interface OfferingPricingTier {
  tierType: string;
  amountMinor: number;
  currency: string;
}

export interface TalentServiceOfferingView {
  id: string;
  serviceCode: CanonicalServiceCode;
  serviceName: string;
  pricingMode: 'fixed' | 'quote';
  description: string | null;
  defaultDeliveryHours: number | null;
  expressEnabled: boolean;
  expressDeliveryHours: number | null;
  commercialLicenseEnabled: boolean;
  configJson: Record<string, unknown>;
  pricingTiers: OfferingPricingTier[];
  personalBaseInr: number;
  expressSurchargeInr: number;
  commercialBaseInr: number | null;
  startingGuideInr: number;
  eventTimezone: string;
  guideDurationMinutes: number;
  milestoneTemplate: string;
}

export interface TalentProfileViewModel {
  id: string;
  slug: string;
  displayName: string;
  headline: string;
  dynastyTag: string;
  categoryLabel: string;
  bio: string;
  portraitUrl: string;
  coverImageUrl: string;
  superstarBadge: string;
  verified: boolean;
  completedCalls: string;
  completedBookingsCount: number;
  onTimeSla: string;
  patronScore: string;
  rateInrFormatted: string;
  rateAmountInr: number;
  durationMinutes: number;
  agencyClearanceTitle: string;
  agencyClearanceSubtitle: string;
  sanctionedEngagements: TalentEngagement[];
  slots: TalentSlot[];
  portfolioItems: TalentPortfolioItem[];
  offerings: TalentServiceOfferingView[];
  isFallbackMock: boolean;
  hasShoutoutOffering: boolean;
}

export interface PublicTalentApiResponse {
  profile: {
    id: string;
    slug: string;
    displayName: string;
    headline: string | null;
    bio: string | null;
    profileImageUrl?: string | null;
    coverImageUrl?: string | null;
    completedBookingsCount?: number;
    verificationStatus: string;
    socialLinks?: Record<string, string>;
    categories?: Array<{ slug: string; name: string }>;
    languages?: Array<{ code: string; name: string }>;
    offerings?: Array<{
      id: string;
      serviceCode: string;
      serviceName: string;
      pricingMode: string;
      description: string | null;
      defaultDeliveryHours: number | null;
      expressEnabled?: boolean;
      expressDeliveryHours?: number | null;
      commercialLicenseEnabled?: boolean;
      configJson?: Record<string, unknown>;
      pricingTiers?: OfferingPricingTier[];
    }>;
    portfolioItems?: TalentPortfolioItem[];
  };
}

function mapRawOffering(
  raw: NonNullable<PublicTalentApiResponse['profile']['offerings']>[number],
): TalentServiceOfferingView {
  const tiers = raw.pricingTiers ?? [];
  const tierMinor = (tierType: string) =>
    tiers.find((t) => t.tierType === tierType)?.amountMinor ?? null;

  const baseMinor = tierMinor('shoutout_personal_base') ?? tierMinor('quote_starting_guide') ?? tiers[0]?.amountMinor ?? 500000;
  const expressMinor = tierMinor('shoutout_express_surcharge') ?? 0;
  const commercialMinor = tierMinor('shoutout_commercial_base');
  const startingMinor = tierMinor('quote_starting_guide') ?? baseMinor;

  const cfg = raw.configJson ?? {};
  const desc = raw.description ?? '';

  const tzMatch = desc.match(/Primary TZ:\s*([^)]+)/i);
  const minsMatch = desc.match(/(\d+)\s*mins/i);

  const eventTimezone =
    typeof cfg.eventTimezone === 'string' && cfg.eventTimezone.trim()
      ? cfg.eventTimezone.trim()
      : tzMatch?.[1]?.trim() || 'Asia/Kolkata';

  const guideDurationMinutes =
    typeof cfg.guideDurationMinutes === 'number' && cfg.guideDurationMinutes > 0
      ? cfg.guideDurationMinutes
      : minsMatch?.[1]
        ? Number(minsMatch[1])
        : 90;

  const milestoneTemplate =
    typeof cfg.milestoneTemplate === 'string' && cfg.milestoneTemplate.trim()
      ? cfg.milestoneTemplate.trim()
      : desc || '30% Signing Milestone • 40% Shoot Production • 30% Campaign Launch';

  return {
    id: raw.id,
    serviceCode: raw.serviceCode as CanonicalServiceCode,
    serviceName: raw.serviceName,
    pricingMode: raw.pricingMode === 'fixed' ? 'fixed' : 'quote',
    description: raw.description,
    defaultDeliveryHours: raw.defaultDeliveryHours,
    expressEnabled: Boolean(raw.expressEnabled),
    expressDeliveryHours: raw.expressDeliveryHours ?? 24,
    commercialLicenseEnabled: Boolean(raw.commercialLicenseEnabled),
    configJson: cfg,
    pricingTiers: tiers,
    personalBaseInr: Math.round(baseMinor / 100),
    expressSurchargeInr: Math.round(expressMinor / 100),
    commercialBaseInr: commercialMinor !== null ? Math.round(commercialMinor / 100) : null,
    startingGuideInr: Math.round(startingMinor / 100),
    eventTimezone,
    guideDurationMinutes,
    milestoneTemplate,
  };
}

const MOCK_OFFERINGS: TalentServiceOfferingView[] = [
  mapRawOffering({
    id: 'mock-off-shoutout',
    serviceCode: 'personal_video_shoutout',
    serviceName: 'Personal Video Shoutouts',
    pricingMode: 'fixed',
    description: 'Personalized 1-on-1 video message & bespoke celebration dedication.',
    defaultDeliveryHours: 72,
    expressEnabled: true,
    expressDeliveryHours: 24,
    commercialLicenseEnabled: true,
    pricingTiers: [
      { tierType: 'shoutout_personal_base', amountMinor: 15000000, currency: 'INR' },
      { tierType: 'shoutout_express_surcharge', amountMinor: 5000000, currency: 'INR' },
      { tierType: 'shoutout_commercial_base', amountMinor: 35000000, currency: 'INR' },
    ],
  }),
  mapRawOffering({
    id: 'mock-off-promo',
    serviceCode: 'social_media_promotion',
    serviceName: 'Social Media Promotions',
    pricingMode: 'quote',
    description: 'Quote-based brand post / reel campaign with agreed creative publication.',
    defaultDeliveryHours: null,
    pricingTiers: [{ tierType: 'quote_starting_guide', amountMinor: 40000000, currency: 'INR' }],
  }),
  mapRawOffering({
    id: 'mock-off-endorse',
    serviceCode: 'brand_endorsement',
    serviceName: 'Brand Endorsements',
    pricingMode: 'quote',
    description: '30% Signing Milestone • 40% Shoot Production • 30% Campaign Launch',
    defaultDeliveryHours: null,
    configJson: {
      milestoneTemplate: '30% Signing Milestone • 40% Shoot Production • 30% Campaign Launch',
    },
    pricingTiers: [{ tierType: 'quote_starting_guide', amountMinor: 250000000, currency: 'INR' }],
  }),
  mapRawOffering({
    id: 'mock-off-event',
    serviceCode: 'live_appearance_event',
    serviceName: 'Live Appearances and Events',
    pricingMode: 'quote',
    description: 'Private gala, keynote or red-carpet appearance (90 mins • Primary TZ: Asia/Kolkata).',
    defaultDeliveryHours: null,
    configJson: { eventTimezone: 'Asia/Kolkata', guideDurationMinutes: 90 },
    pricingTiers: [{ tierType: 'quote_starting_guide', amountMinor: 150000000, currency: 'INR' }],
  }),
];

export const MAHESH_BABU_MOCK: TalentProfileViewModel = {
  id: 'mock-mahesh-babu',
  slug: 'mahesh-babu',
  displayName: 'Mahesh Babu',
  headline: 'Tollywood Cinema Superstar & Humanitarian',
  dynastyTag: 'Ghattamaneni Dynasty',
  categoryLabel: 'Tollywood Cinema',
  bio: 'Celebrated Indian film icon, Ghattamaneni heir, and humanitarian. Dedicated to creating memorable, personal moments for ardent fans, corporate patrons, and philanthropic partners through bespoke 1-on-1 virtual chambers.',
  portraitUrl: '',
  coverImageUrl: '',
  superstarBadge: 'SUPERSTAR ICON',
  verified: true,
  completedCalls: '340+',
  completedBookingsCount: 340,
  onTimeSla: '99.8%',
  patronScore: '4.99',
  rateInrFormatted: '₹1,50,000',
  rateAmountInr: 150000,
  durationMinutes: 10,
  agencyClearanceTitle: 'Direct Agency Clearance',
  agencyClearanceSubtitle: 'GMB Entertainment Pvt Ltd Authorized Mandate',
  sanctionedEngagements: [
    {
      icon: 'cake',
      label: 'Personalized Birthday / Anniversary Wishes & Blessings',
    },
    {
      icon: 'psychology',
      label: 'Creative Career Guidance & Industry Mentorship',
    },
    {
      icon: 'theater_comedy',
      label: 'Telugu Cinema Dialogue Recitation & Special Dedications',
    },
  ],
  slots: [],
  portfolioItems: [],
  offerings: MOCK_OFFERINGS,
  isFallbackMock: true,
  hasShoutoutOffering: false,
};

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function mapApiProfileToTalentView(
  data: PublicTalentApiResponse['profile'],
): TalentProfileViewModel {
  const mappedOfferings = (data.offerings ?? []).map(mapRawOffering);
  const shoutoutOffering = mappedOfferings.find(
    (o) => o.serviceCode === 'personal_video_shoutout',
  );
  const primaryOffering = shoutoutOffering ?? mappedOfferings[0];

  const rateAmountInr = primaryOffering
    ? primaryOffering.pricingMode === 'fixed'
      ? primaryOffering.personalBaseInr
      : primaryOffering.startingGuideInr
    : 5000;

  const completedCount = data.completedBookingsCount ?? 0;

  return {
    ...MAHESH_BABU_MOCK,
    id: data.id,
    slug: data.slug,
    displayName: data.displayName,
    headline: data.headline ?? 'Verified CelebrityForMe Artist',
    dynastyTag: data.headline ?? 'Verified Talent Roster',
    bio:
      data.bio ??
      'Verified CelebrityForMe talent profile available for bespoke 1-on-1 interactions.',
    categoryLabel: data.categories?.[0]?.name ?? 'Verified Roster',
    portraitUrl: data.profileImageUrl ?? '',
    coverImageUrl: data.coverImageUrl ?? '',
    verified: data.verificationStatus === 'verified',
    completedBookingsCount: completedCount,
    completedCalls: String(completedCount),
    rateAmountInr,
    rateInrFormatted: formatInr(rateAmountInr),
    agencyClearanceTitle: 'Direct Agency Clearance',
    agencyClearanceSubtitle: `${data.displayName} Verified Management Mandate`,
    portfolioItems: data.portfolioItems ?? [],
    offerings: mappedOfferings,
    isFallbackMock: false,
    hasShoutoutOffering: Boolean(shoutoutOffering),
  };
}
