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

export interface TalentProfileViewModel {
  id: string;
  slug: string;
  displayName: string;
  headline: string;
  dynastyTag: string;
  categoryLabel: string;
  bio: string;
  portraitUrl: string;
  superstarBadge: string;
  verified: boolean;
  completedCalls: string;
  onTimeSla: string;
  patronScore: string;
  rateInrFormatted: string;
  rateAmountInr: number;
  durationMinutes: number;
  agencyClearanceTitle: string;
  agencyClearanceSubtitle: string;
  sanctionedEngagements: TalentEngagement[];
  slots: TalentSlot[];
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
      pricingTiers?: Array<{
        tierType: string;
        amountMinor: number;
        currency: string;
      }>;
    }>;
  };
}

export const MAHESH_BABU_MOCK: TalentProfileViewModel = {
  id: 'mock-mahesh-babu',
  slug: 'mahesh-babu',
  displayName: 'Mahesh Babu',
  headline: 'Tollywood Cinema Superstar & Humanitarian',
  dynastyTag: 'Ghattamaneni Dynasty',
  categoryLabel: 'Tollywood Cinema',
  bio: 'Celebrated Indian film icon, Ghattamaneni heir, and humanitarian. Dedicated to creating memorable, personal moments for ardent fans, corporate patrons, and philanthropic partners through bespoke 1-on-1 virtual chambers.',
  portraitUrl:
    'https://lh3.googleusercontent.com/aida-public/AB6AXuAq7dt0kTiGLMGnaqSS1mhUPO1ZMeRt6hMFc3pk7WwBoyIWOAcZb8Iq3u6gbFP0XvKtd_JfGKBSOt56g4go5S4nynnsrVMGtDv5FxeOFDZYVXZmmaisguFRLuMZWrkcEETL93OLPMhw5f7zowkSWw7coBTFHZrLpMh4ZnPZWuNGSPZo4tU_IQ_dN_ogNRV0ao4boOsRLPtFs_AJq1rBMX8qKHAzb6LQx0ZowlSbdU2B25C4z6XeNuXF7Q',
  superstarBadge: 'SUPERSTAR ICON',
  verified: true,
  completedCalls: '340+',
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
  slots: [
    { time24: '18:00', label: '06:00 PM', status: 'available', statusLabel: 'Available' },
    { time24: '18:15', label: '06:15 PM', status: 'available', statusLabel: 'Available' },
    { time24: '18:30', label: '06:30 PM', status: 'optimal', statusLabel: 'Optimal Window' },
    { time24: '18:45', label: '06:45 PM', status: 'available', statusLabel: 'Available' },
    { time24: '19:00', label: '07:00 PM', status: 'available', statusLabel: 'Available' },
    { time24: '19:15', label: '07:15 PM', status: 'reserved', statusLabel: 'Reserved' },
    { time24: '20:30', label: '08:30 PM', status: 'last_call', statusLabel: 'Last Call' },
    { time24: '20:45', label: '08:45 PM', status: 'reserved', statusLabel: 'Reserved' },
  ],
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
  const shoutoutOffering = data.offerings?.find(
    (o) => o.serviceCode === 'personal_video_shoutout',
  );
  const primaryOffering = shoutoutOffering ?? data.offerings?.[0];
  const primaryTier =
    primaryOffering?.pricingTiers?.find((t) => t.tierType === 'shoutout_personal_base') ??
    primaryOffering?.pricingTiers?.[0];

  const rateAmountInr = primaryTier ? Math.round(primaryTier.amountMinor / 100) : 5000;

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
    portraitUrl: data.slug === 'mahesh-babu' ? MAHESH_BABU_MOCK.portraitUrl : '',
    verified: data.verificationStatus === 'verified',
    rateAmountInr,
    rateInrFormatted: formatInr(rateAmountInr),
    agencyClearanceTitle: 'Direct Agency Clearance',
    agencyClearanceSubtitle: `${data.displayName} Verified Management Mandate`,
    isFallbackMock: false,
    hasShoutoutOffering: Boolean(shoutoutOffering),
  };
}
