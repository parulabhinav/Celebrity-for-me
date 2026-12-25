'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, ApiClientError, getStoredTokens } from '@cfm/api/apiClient';
import { useAuth } from '@cfm/api/AuthContext';
import { GlassCard } from '@cfm/ui/GlassCard';
import { InitialsAvatar, InitialsCover } from '@cfm/ui/InitialsAvatar';
import { useWishlist } from '@cfm/api/wishlist';
import {
  createQuoteRequest,
  createShoutoutBooking,
  ensureCustomerProfile,
  getBookingById,
  getBookingFlowConfig,
  initiatePayment,
  triggerMockPaymentCapturedWebhook,
} from '@cfm/api/bookings';
import { getPublicTalentAvailability } from '@cfm/api/portal';
import {
  buildMonthGrid,
  formatDurationLabel,
  getNextWeekWindow,
  isDateWithinNextWeek,
} from '@cfm/api/availabilityCalendar';
import {
  CANONICAL_SERVICE_ORDER,
  type CanonicalServiceCode,
  formatInr,
  MAHESH_BABU_MOCK,
  mapApiProfileToTalentView,
  type PublicTalentApiResponse,
  type TalentServiceOfferingView,
} from '@cfm/api/mockTalents';

const PURPOSE_OPTIONS = [
  {
    value: 'wish',
    icon: 'cake',
    title: 'Celebration Wish',
    subtitle: 'Birthday, Anniversary',
    occasion: 'Birthday Celebration',
  },
  {
    value: 'mentor',
    icon: 'psychology',
    title: 'Mentorship & Advice',
    subtitle: 'Film, Philanthropy',
    occasion: 'Mentorship & Career Advice',
  },
  {
    value: 'dialogue',
    icon: 'record_voice_over',
    title: 'Dialogue Recitation',
    subtitle: 'Iconic Film Lines',
    occasion: 'Special Dialogue Dedication',
  },
] as const;

const DEFAULT_DIRECTIVES =
  "Dear Mahesh garu, this is a milestone surprise for my father's 60th birthday who has been your greatest admirer since Murari and Okkadu. Please mention his name 'Srinivas Rao' and share your warm blessings!";

export function TalentBookingView({ slug }: { slug: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isAuthenticated } = useAuth();
  const { isSaved, toggle: toggleWishlist } = useWishlist();

  const {
    data: queryResult,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['discovery-talent', slug],
    queryFn: async (): Promise<{ profile: PublicTalentApiResponse['profile'] | null; is404: boolean }> => {
      try {
        const res = await apiClient.get<PublicTalentApiResponse>(
          `/api/v1/discovery/talents/${encodeURIComponent(slug)}`,
          { skipAuth: true },
        );
        return { profile: res.data.profile, is404: false };
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 404) {
          return { profile: null, is404: true };
        }
        throw err;
      }
    },
    retry: false,
    staleTime: 60_000,
  });

  const talent = useMemo(() => {
    if (queryResult?.profile) {
      return mapApiProfileToTalentView(queryResult.profile);
    }
    if (queryResult?.is404) {
      return {
        ...MAHESH_BABU_MOCK,
        slug,
      };
    }
    return null;
  }, [queryResult, slug]);

  const [purpose, setPurpose] = useState<string>('wish');
  const [selectedServiceState, setSelectedServiceState] =
    useState<CanonicalServiceCode | null>(null);
  const [licenseType, setLicenseType] = useState<'personal' | 'commercial'>('personal');
  const [expressDelivery, setExpressDelivery] = useState<boolean>(false);
  const [commercialBrief, setCommercialBrief] = useState<string>('');
  const [promoPlatform, setPromoPlatform] = useState<string>('Instagram');
  const [promoFormat, setPromoFormat] = useState<string>('Reel / Short');
  const [promoObjective, setPromoObjective] = useState<string>('');
  const [promoBudgetInr, setPromoBudgetInr] = useState<string>('');
  const [promoNoGuarantee, setPromoNoGuarantee] = useState<boolean>(false);
  const [endorsementScope, setEndorsementScope] = useState<string>('3-Month Digital');
  const [endorsementUsageRights, setEndorsementUsageRights] = useState<string>(
    'India Digital + Paid Social Media',
  );
  const [endorsementBudgetInr, setEndorsementBudgetInr] = useState<string>('');
  const [liveEventMode, setLiveEventMode] = useState<'online' | 'offline'>('online');
  const [liveEventDurationMinutes, setLiveEventDurationMinutes] = useState<number>(60);
  const [liveEventLocation, setLiveEventLocation] = useState<string>('');
  const [liveEventDeliverables, setLiveEventDeliverables] = useState<string>('');
  const [liveEventBudgetInr, setLiveEventBudgetInr] = useState<string>('');
  const nextWeekDefault = useMemo(() => getNextWeekWindow(), []);
  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() => {
    const [y, m] = nextWeekDefault.weekStartDate.split('-').map(Number);
    return { year: y!, month: (m ?? 1) - 1 };
  });
  const [selectedDateIso, setSelectedDateIso] = useState<string>(nextWeekDefault.weekStartDate);
  const [selectedSlotRange, setSelectedSlotRange] = useState<{
    start: string;
    end: string;
  } | null>(null);
  const [recipientName, setRecipientName] = useState<string>('Srinivas Rao');
  const [directives, setDirectives] = useState<string>(DEFAULT_DIRECTIVES);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [bookingProgress, setBookingProgress] = useState<string | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [authToast, setAuthToast] = useState<string | null>(null);
  const [dispatchedBooking, setDispatchedBooking] = useState<{
    id: string;
    bookingReference: string;
    amountFormatted: string;
    status: string;
    isAcceptFirst?: boolean;
    isQuoteRequest?: boolean;
    isMockPreview?: boolean;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: bookingConfig } = useQuery({
    queryKey: ['booking-flow-config'],
    queryFn: getBookingFlowConfig,
    staleTime: 60_000,
    retry: false,
  });

  const isAcceptFirst = bookingConfig?.bookingFlowMode !== 'PAY_FIRST';

  const { data: availabilityData, isLoading: loadingAvailability } = useQuery({
    queryKey: ['public-talent-availability', talent?.id],
    queryFn: () => getPublicTalentAvailability(talent!.id),
    enabled: Boolean(talent && !talent.isFallbackMock),
    staleTime: 30_000,
    retry: false,
  });

  const nextWeekWindow = availabilityData?.nextWeekWindow ?? nextWeekDefault;

  const monthCells = useMemo(
    () => buildMonthGrid(calendarMonth.year, calendarMonth.month),
    [calendarMonth.year, calendarMonth.month],
  );

  const nextWeekDates = useMemo(() => availabilityData?.dates ?? [], [availabilityData?.dates]);

  const dateAvailabilityMap = useMemo(() => {
    const map = new Map<string, (typeof nextWeekDates)[number]>();
    for (const d of nextWeekDates) {
      map.set(d.dateIso, d);
    }
    return map;
  }, [nextWeekDates]);

  const firstBookableDate = useMemo(
    () => nextWeekDates.find((d) => d.slots.length > 0 && !d.isBlocked) ?? null,
    [nextWeekDates],
  );

  const activeDateIso = useMemo(() => {
    const current = dateAvailabilityMap.get(selectedDateIso);
    if (current && current.slots.length > 0) return current.dateIso;
    if (firstBookableDate) return firstBookableDate.dateIso;
    return selectedDateIso;
  }, [dateAvailabilityMap, firstBookableDate, selectedDateIso]);

  const selectedDateEntry = dateAvailabilityMap.get(activeDateIso);
  const realSlotsForSelectedDate = useMemo(
    () => selectedDateEntry?.slots ?? [],
    [selectedDateEntry?.slots],
  );

  const activeSlot = useMemo(() => {
    if (realSlotsForSelectedDate.length === 0) return null;
    if (selectedSlotRange) {
      const match = realSlotsForSelectedDate.find(
        (s) =>
          s.startTimeLocal === selectedSlotRange.start &&
          s.endTimeLocal === selectedSlotRange.end,
      );
      if (match) return match;
    }
    return realSlotsForSelectedDate[0] ?? null;
  }, [realSlotsForSelectedDate, selectedSlotRange]);

  const hasAnyPublishedNextWeekSlots = useMemo(
    () => Boolean(availabilityData?.published && nextWeekDates.some((d) => d.slots.length > 0)),
    [availabilityData?.published, nextWeekDates],
  );

  const enabledOfferingMap = useMemo(() => {
    const map = new Map<CanonicalServiceCode, TalentServiceOfferingView>();
    for (const offering of talent?.offerings ?? []) {
      map.set(offering.serviceCode, offering);
    }
    return map;
  }, [talent?.offerings]);

  const selectedServiceCode: CanonicalServiceCode = useMemo(() => {
    if (selectedServiceState && enabledOfferingMap.has(selectedServiceState)) {
      return selectedServiceState;
    }
    if (enabledOfferingMap.has('personal_video_shoutout')) {
      return 'personal_video_shoutout';
    }
    const first = talent?.offerings?.[0]?.serviceCode;
    return first ?? 'personal_video_shoutout';
  }, [enabledOfferingMap, selectedServiceState, talent?.offerings]);

  const activeOffering = enabledOfferingMap.get(selectedServiceCode) ?? null;

  const dynamicPricing = useMemo(() => {
    const fallbackInr = talent?.rateAmountInr ?? 150000;
    if (selectedServiceCode === 'personal_video_shoutout') {
      const effectiveLicense: 'personal' | 'commercial' =
        licenseType === 'commercial' && activeOffering?.commercialLicenseEnabled
          ? 'commercial'
          : 'personal';
      const baseInr =
        effectiveLicense === 'commercial'
          ? (activeOffering?.commercialBaseInr ??
            activeOffering?.personalBaseInr ??
            fallbackInr)
          : (activeOffering?.personalBaseInr ?? fallbackInr);
      const expressInr =
        expressDelivery && activeOffering?.expressEnabled
          ? (activeOffering.expressSurchargeInr ?? 0)
          : 0;
      const totalInr = baseInr + expressInr;
      const slaHours =
        expressInr > 0
          ? (activeOffering?.expressDeliveryHours ?? 24)
          : (activeOffering?.defaultDeliveryHours ?? 72);

      return {
        isQuoteBased: false,
        baseInr,
        expressInr,
        guideInr: baseInr,
        effectiveInr: totalInr,
        effectiveLicense,
        cardLabel:
          effectiveLicense === 'commercial'
            ? 'Commercial License Honorarium'
            : 'Fixed Booking Honorarium',
        unitLabel:
          expressInr > 0
            ? `INR · Express ${slaHours}h Delivery`
            : `INR · Standard ${slaHours}h SLA`,
      };
    }

    const guideInr = activeOffering?.startingGuideInr ?? fallbackInr;
    if (selectedServiceCode === 'social_media_promotion') {
      const parsed = Number(promoBudgetInr.replace(/[^0-9]/g, ''));
      const effectiveInr = parsed > 0 ? parsed : guideInr;
      return {
        isQuoteBased: true,
        baseInr: guideInr,
        expressInr: 0,
        guideInr,
        effectiveInr,
        effectiveLicense: 'personal' as const,
        cardLabel: 'Starting Quote Guide • Promotion',
        unitLabel: `${promoPlatform} · ${promoFormat}`,
      };
    }

    if (selectedServiceCode === 'brand_endorsement') {
      const parsed = Number(endorsementBudgetInr.replace(/[^0-9]/g, ''));
      const effectiveInr = parsed > 0 ? parsed : guideInr;
      return {
        isQuoteBased: true,
        baseInr: guideInr,
        expressInr: 0,
        guideInr,
        effectiveInr,
        effectiveLicense: 'commercial' as const,
        cardLabel: 'Starting Retainer Guide • Endorsement',
        unitLabel: endorsementScope,
      };
    }

    const parsedLive = Number(liveEventBudgetInr.replace(/[^0-9]/g, ''));
    const durationHours = Math.max(1, liveEventDurationMinutes / 60);
    const offlineScaledGuide =
      liveEventMode === 'offline'
        ? Math.round(guideInr * (1 + Math.max(0, durationHours - 1) * 0.25))
        : guideInr;
    const effectiveInr = parsedLive > 0 ? parsedLive : offlineScaledGuide;
    return {
      isQuoteBased: true,
      baseInr: offlineScaledGuide,
      expressInr: 0,
      guideInr,
      effectiveInr,
      effectiveLicense: 'commercial' as const,
      cardLabel:
        liveEventMode === 'offline'
          ? `Starting Quote Guide • Offline ${durationHours}h`
          : 'Starting Quote Guide • Online 1h',
      unitLabel: `${activeOffering?.eventTimezone ?? 'Asia/Kolkata (IST)'} · ${
        liveEventMode === 'offline'
          ? `In-Person (${durationHours}h)`
          : `Virtual (${liveEventDurationMinutes}m)`
      }`,
    };
  }, [
    activeOffering,
    endorsementBudgetInr,
    endorsementScope,
    expressDelivery,
    licenseType,
    liveEventBudgetInr,
    liveEventDurationMinutes,
    liveEventMode,
    promoBudgetInr,
    promoFormat,
    promoPlatform,
    selectedServiceCode,
    talent?.rateAmountInr,
  ]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setUploadedFileName(file.name);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError(null);
    setAuthToast(null);

    const { accessToken } = getStoredTokens();
    if (!isAuthenticated || !accessToken) {
      setAuthToast('Please sign in to book.');
      setTimeout(() => {
        router.push(`/login?next=${encodeURIComponent(`/talent/${slug}`)}&reason=signin_required`);
      }, 650);
      return;
    }

    if (!talent) return;

    if (talent.isFallbackMock || !activeOffering) {
      if (!talent.isFallbackMock && !activeOffering) {
        setBookingError('This service offering is not currently enabled by the celebrity.');
        return;
      }
      setDispatchedBooking({
        id: 'cf-8812-mbabu',
        bookingReference: 'CFM-MOCK8812',
        amountFormatted: formatInr(dynamicPricing.effectiveInr),
        status: 'preview_only',
        isQuoteRequest: dynamicPricing.isQuoteBased,
        isMockPreview: true,
      });
      return;
    }

    if (selectedServiceCode !== 'personal_video_shoutout') {
      if (selectedServiceCode === 'social_media_promotion' && !promoNoGuarantee) {
        setBookingError(
          'Please check the mandatory No-Guarantee Acknowledgment before requesting a Social Media Promotion quote.',
        );
        return;
      }
      if (
        selectedServiceCode === 'live_appearance_event' &&
        liveEventMode === 'offline' &&
        !liveEventLocation.trim()
      ) {
        setBookingError(
          'Please enter the city and venue location for an Offline In-Person appearance.',
        );
        return;
      }

      try {
        setBookingProgress('Verifying patron customer profile...');
        const customerProfileId = await ensureCustomerProfile(
          user?.name || user?.email?.split('@')[0] || 'Patron VIP',
        );

        setBookingProgress('Submitting formal quote request...');
        const preferredSlotSummary = activeSlot
          ? {
              dateIso: activeSlot.dateIso,
              startTimeLocal: activeSlot.startTimeLocal,
              endTimeLocal: activeSlot.endTimeLocal,
              appearanceType: activeSlot.appearanceType,
              location: activeSlot.location ?? null,
            }
          : null;

        const brief: Record<string, unknown> =
          selectedServiceCode === 'social_media_promotion'
            ? {
                platform: promoPlatform,
                format: promoFormat,
                objective: promoObjective.trim() || directives.trim(),
                noGuaranteeAcknowledged: true,
                startingGuideInr: dynamicPricing.guideInr,
                proposedBudgetInr: dynamicPricing.effectiveInr,
                directives: directives.trim(),
                preferredSlot: preferredSlotSummary,
              }
            : selectedServiceCode === 'brand_endorsement'
              ? {
                  campaignScope: endorsementScope,
                  usageRights: endorsementUsageRights.trim() || 'India Digital',
                  milestoneTemplate:
                    activeOffering.milestoneTemplate ||
                    '30% Signing Milestone • 40% Shoot Production • 30% Campaign Launch',
                  startingGuideInr: dynamicPricing.guideInr,
                  proposedBudgetInr: dynamicPricing.effectiveInr,
                  directives: directives.trim(),
                  preferredSlot: preferredSlotSummary,
                }
              : {
                  appearanceMode: liveEventMode,
                  durationMinutes: liveEventDurationMinutes,
                  eventTimezone: activeOffering.eventTimezone || 'Asia/Kolkata (IST)',
                  location:
                    liveEventMode === 'offline'
                      ? liveEventLocation.trim()
                      : 'Virtual / Private Video Relay',
                  deliverables: liveEventDeliverables.trim() || directives.trim(),
                  startingGuideInr: dynamicPricing.guideInr,
                  estimatedGuideInr: dynamicPricing.baseInr,
                  proposedBudgetInr: dynamicPricing.effectiveInr,
                  directives: directives.trim(),
                  preferredSlot: preferredSlotSummary,
                };

        const createdQuote = await createQuoteRequest({
          customerProfileId,
          talentProfileId: talent.id,
          serviceCode: selectedServiceCode,
          proposedAmountMinor: Math.max(100, Math.round(dynamicPricing.effectiveInr * 100)),
          currency: 'INR',
          brief,
          notes: directives.trim() || undefined,
        });

        await queryClient.invalidateQueries({ queryKey: ['my-quotes'] });
        setBookingProgress(null);
        setDispatchedBooking({
          id: createdQuote.id,
          bookingReference: createdQuote.quoteReference,
          amountFormatted: formatInr(
            Math.round(
              (createdQuote.currentAmountMinor ?? dynamicPricing.effectiveInr * 100) / 100,
            ),
          ),
          status: createdQuote.status,
          isQuoteRequest: true,
        });
        return;
      } catch (err) {
        setBookingProgress(null);
        setBookingError(
          err instanceof Error
            ? err.message
            : 'Unable to submit quote request. Please check your inputs and try again.',
        );
        return;
      }
    }

    try {
      setBookingProgress('Verifying patron customer profile...');
      const customerProfileId = await ensureCustomerProfile(
        user?.name || user?.email?.split('@')[0] || 'Patron VIP',
      );

      setBookingProgress('Creating idempotent booking mandate...');
      const selectedPurpose =
        PURPOSE_OPTIONS.find((opt) => opt.value === purpose)?.occasion ?? 'Special Occasion';

      if (!activeSlot) {
        setBookingProgress(null);
        setBookingError('Please select a valid published next-week date and slot before booking.');
        return;
      }

      const created = await createShoutoutBooking({
        customerProfileId,
        talentProfileId: talent.id,
        recipientName: recipientName.trim() || 'Patron VIP',
        occasion: selectedPurpose,
        licenseType: dynamicPricing.effectiveLicense,
        commercialBrief:
          dynamicPricing.effectiveLicense === 'commercial'
            ? commercialBrief.trim() || directives.trim() || 'Commercial brand campaign usage'
            : undefined,
        expressDelivery: Boolean(activeOffering.expressEnabled && expressDelivery),
        requestedDate: activeSlot.dateIso,
        requestedSlotStart: activeSlot.startTimeLocal,
        requestedSlotEnd: activeSlot.endTimeLocal,
        messageContext: `${directives.trim() || 'Personalized VIP greeting.'}${uploadedFileName ? ` [Ref File: ${uploadedFileName}]` : ''} [Booked Slot: ${activeSlot.dateIso} ${activeSlot.startTimeLocal}-${activeSlot.endTimeLocal}]`,
      });

      const amountFormatted = formatInr(Math.round(created.totalAmountMinor / 100));

      if (created.bookingStatus === 'awaiting_talent_response' || isAcceptFirst) {
        setDispatchedBooking({
          id: created.id,
          bookingReference: created.bookingReference,
          amountFormatted,
          status: created.bookingStatus,
          isAcceptFirst: true,
        });
        await queryClient.invalidateQueries({ queryKey: ['my-bookings'] });
        setBookingProgress(null);
        setTimeout(() => {
          router.push(`/booking/${created.id}`);
        }, 900);
        return;
      }

      setDispatchedBooking({
        id: created.id,
        bookingReference: created.bookingReference,
        amountFormatted,
        status: created.bookingStatus,
      });

      setBookingProgress('Initiating mock escrow payment order...');
      const paymentOrder = created.paymentOrder?.providerOrderId
        ? created.paymentOrder
        : await initiatePayment(created.id);

      setBookingProgress('Simulating signed payment.captured webhook...');
      await triggerMockPaymentCapturedWebhook({
        orderId: paymentOrder.providerOrderId,
        amountMinor: paymentOrder.amountMinor,
        currency: paymentOrder.currency,
      });

      setBookingProgress('Confirming transition to awaiting_talent_response...');
      let latestStatus = created.bookingStatus;
      for (let attempt = 0; attempt < 6; attempt++) {
        const refreshed = await getBookingById(created.id);
        latestStatus = refreshed.bookingStatus;
        if (latestStatus !== 'pending_payment') {
          break;
        }
        await new Promise((r) => setTimeout(r, 400));
      }

      setDispatchedBooking({
        id: created.id,
        bookingReference: created.bookingReference,
        amountFormatted,
        status: latestStatus,
      });

      await queryClient.invalidateQueries({ queryKey: ['my-bookings'] });
      setBookingProgress(null);
      router.push(`/booking/${created.id}`);
    } catch (err) {
      setBookingProgress(null);
      if (err instanceof ApiClientError && err.status === 401) {
        setAuthToast('Please sign in to book.');
        setTimeout(() => {
          router.push(`/login?next=${encodeURIComponent(`/talent/${slug}`)}&reason=signin_required`);
        }, 650);
        return;
      }
      if (err instanceof ApiClientError) {
        if (err.status === 409) {
          void queryClient.invalidateQueries({ queryKey: ['public-talent-availability', talent.id] });
        }
        setBookingError(`${err.message} (${err.code})`);
      } else if (err instanceof Error) {
        setBookingError(err.message);
      } else {
        setBookingError('Failed to submit booking request.');
      }
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl flex justify-center">
        <GlassCard surface="1" className="px-space-xl py-space-lg flex items-center gap-3">
          <span className="w-2.5 h-2.5 rounded-full bg-secondary animate-ping" />
          <span className="font-label-md text-label-md text-primary">
            Loading verified talent credentials...
          </span>
        </GlassCard>
      </div>
    );
  }

  if (isError || !talent) {
    return (
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl">
        <GlassCard surface="2" className="p-space-xl max-w-xl mx-auto text-center space-y-3">
          <span className="material-symbols-outlined text-4xl text-error">cloud_off</span>
          <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
            Unable to Load Talent Profile
          </h2>
          <p className="font-body-md text-body-md text-on-surface-variant">
            {error instanceof ApiClientError
              ? error.message
              : 'Could not reach http://localhost:3000. Verify the backend is running and CORS allows http://localhost:3001.'}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="px-6 py-2.5 rounded-full bg-primary text-on-primary font-label-md text-label-md font-bold"
          >
            Retry
          </button>
        </GlassCard>
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full">
      <div className="relative w-full max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-xl">
        {/* Breadcrumb & Top VIP Status Header */}
        <div className="flex flex-wrap items-center justify-between gap-space-sm mb-space-lg">
          <div className="flex items-center gap-space-xs text-on-surface-variant font-label-md text-label-md">
            <Link className="hover:text-primary transition-colors" href="/discover">
              Talent Directory
            </Link>
            <span className="material-symbols-outlined text-[14px]">chevron_right</span>
            <Link className="hover:text-primary transition-colors" href="/discover">
              {talent.categoryLabel}
            </Link>
            <span className="material-symbols-outlined text-[14px]">chevron_right</span>
            <span className="text-primary font-bold">{talent.displayName}</span>
          </div>

          <div className="flex items-center gap-2">
            {talent.isFallbackMock ? (
              <span className="px-3 py-1.5 rounded-full bg-secondary-fixed/60 text-on-secondary-fixed font-label-caps text-label-caps font-bold">
                404 Fallback Preview
              </span>
            ) : (
              <span className="px-3 py-1.5 rounded-full bg-primary-fixed text-on-primary-fixed font-label-caps text-label-caps font-bold">
                Live Backend Profile
              </span>
            )}

            <div className="inline-flex items-center gap-space-xs px-3.5 py-1.5 rounded-full bg-surface-container-lowest/90 backdrop-blur-md shadow-sm">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-secondary opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-secondary" />
              </span>
              <span className="font-label-caps text-label-caps tracking-wider text-secondary uppercase font-bold">
                Live Booking Window Active
              </span>
              <span className="w-1 h-1 rounded-full bg-outline-variant" />
              <span className="font-label-caps text-label-caps text-on-surface-variant">
                IST (UTC+05:30)
              </span>
            </div>

            <button
              type="button"
              onClick={() =>
                toggleWishlist({
                  slug: talent.slug,
                  displayName: talent.displayName,
                  headline: talent.headline,
                  categoryLabel: talent.categoryLabel,
                  rateInrFormatted: talent.rateInrFormatted,
                })
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full font-label-caps text-label-caps font-bold uppercase transition-colors shadow-sm ${
                isSaved(talent.slug)
                  ? 'bg-error-container text-on-error-container'
                  : 'bg-surface-container-lowest/90 text-on-surface-variant hover:text-primary'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[15px] ${
                  isSaved(talent.slug) ? 'material-symbols-filled' : ''
                }`}
              >
                favorite
              </span>
              <span>{isSaved(talent.slug) ? 'Saved' : 'Wishlist'}</span>
            </button>
          </div>
        </div>

        {/* Main Asymmetric 12-Column Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-desktop items-start">
          {/* LEFT COLUMN: Superstar Profile & Credentials (5 Columns) */}
          <div className="lg:col-span-5 flex flex-col gap-space-lg">
            <GlassCard
              surface="1"
              specularRim
              className="rounded-[1rem] bg-surface-container-lowest/80 shadow-xl p-space-lg"
            >
              {/* Hero Portrait Container with Soft Fade Scrim */}
              <div className="relative w-full h-[360px] rounded-[0.75rem] overflow-hidden mb-space-md shadow-md">
                <InitialsCover
                  name={talent.displayName}
                  imageUrl={talent.coverImageUrl || talent.portraitUrl}
                  className="w-full h-[360px]"
                  imgClassName="hover:scale-105 transition-transform duration-700"
                  initialsClassName="text-6xl"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-surface-container-lowest via-transparent to-transparent opacity-90 pointer-events-none" />

                <div className="absolute top-space-sm left-space-sm right-space-sm flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/85 backdrop-blur-md text-white font-label-caps text-label-caps tracking-widest uppercase font-bold shadow-md">
                    <span className="material-symbols-outlined text-[14px] text-secondary-fixed">
                      stars
                    </span>
                    {talent.superstarBadge}
                  </span>
                  {talent.verified && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-lowest/90 backdrop-blur-md text-primary font-label-caps text-label-caps font-bold shadow-sm">
                      <span className="material-symbols-outlined text-[14px] text-primary">
                        verified
                      </span>
                      VERIFIED
                    </span>
                  )}
                </div>

                <div className="absolute bottom-space-xs left-space-sm right-space-sm flex items-end gap-3">
                  <InitialsAvatar
                    name={talent.displayName}
                    imageUrl={talent.portraitUrl}
                    size="lg"
                    className="shrink-0"
                  />
                  <div>
                    <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
                      {talent.dynastyTag}
                    </span>
                    <h1 className="font-display-hero text-headline-lg text-primary tracking-tight font-bold drop-shadow-sm">
                      {talent.displayName}
                    </h1>
                  </div>
                </div>
              </div>

              <p className="font-body-md text-body-md text-on-surface-variant leading-relaxed mb-space-md">
                {talent.bio}
              </p>

              {/* Key Metrics Trio */}
              <div className="grid grid-cols-3 gap-space-xs mb-space-lg">
                <div className="flex flex-col items-center justify-center p-space-sm rounded-[0.75rem] bg-surface-container-low/70 text-center shadow-sm">
                  <span className="font-headline-sm text-headline-sm text-primary font-bold">
                    {talent.isFallbackMock ? talent.completedCalls : talent.completedBookingsCount}
                  </span>
                  <span className="font-label-caps text-label-caps text-on-surface-variant uppercase tracking-wider">
                    Sessions / Events
                  </span>
                </div>
                <div className="flex flex-col items-center justify-center p-space-sm rounded-[0.75rem] bg-surface-container-low/70 text-center shadow-sm">
                  <span className="font-headline-sm text-headline-sm text-secondary font-bold">
                    {talent.onTimeSla}
                  </span>
                  <span className="font-label-caps text-label-caps text-on-surface-variant uppercase tracking-wider">
                    On-Time SLA
                  </span>
                </div>
                <div className="flex flex-col items-center justify-center p-space-sm rounded-[0.75rem] bg-surface-container-low/70 text-center shadow-sm">
                  <div className="flex items-center gap-0.5">
                    <span className="font-headline-sm text-headline-sm text-primary font-bold">
                      {talent.patronScore}
                    </span>
                    <span className="material-symbols-outlined material-symbols-filled text-secondary text-[16px]">
                      star
                    </span>
                  </div>
                  <span className="font-label-caps text-label-caps text-on-surface-variant uppercase tracking-wider">
                    Patron Score
                  </span>
                </div>
              </div>

              {/* Dynamic Honorarium / Quote Guide Card */}
              <div className="p-space-md rounded-[0.75rem] bg-surface-container/60 shadow-inner flex flex-col gap-space-xs mb-space-md">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label-caps text-label-caps text-on-surface-variant uppercase font-bold tracking-wider">
                    {dynamicPricing.cardLabel}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-label-caps text-label-caps font-bold ${
                      dynamicPricing.isQuoteBased
                        ? 'bg-primary-fixed text-primary'
                        : 'bg-secondary-fixed/50 text-on-secondary-fixed'
                    }`}
                  >
                    {dynamicPricing.isQuoteBased ? 'Quote Required' : 'Fixed Price'}
                  </span>
                </div>
                <div className="flex items-baseline gap-space-xs flex-wrap">
                  <span className="font-display-hero text-headline-lg font-bold text-primary">
                    {formatInr(dynamicPricing.effectiveInr)}
                  </span>
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    {dynamicPricing.unitLabel}
                  </span>
                </div>
                {dynamicPricing.isQuoteBased ? (
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    Starting Guide {formatInr(dynamicPricing.guideInr)} · Formal quote issued by{' '}
                    {talent.displayName}&apos;s team before escrow funding.
                  </p>
                ) : dynamicPricing.expressInr > 0 ? (
                  <p className="font-body-sm text-body-sm text-secondary font-semibold">
                    Includes {formatInr(dynamicPricing.baseInr)} base +{' '}
                    {formatInr(dynamicPricing.expressInr)} Express 24h priority surcharge.
                  </p>
                ) : null}
                <div className="flex items-center gap-2 pt-space-xs text-on-surface-variant font-body-sm text-body-sm">
                  <span className="material-symbols-outlined text-[16px] text-primary">
                    verified_user
                  </span>
                  <span>100% Guaranteed Escrow Protection once confirmed.</span>
                </div>
              </div>

              {/* Sanctioned Engagements */}
              <div className="flex flex-col gap-space-xs">
                <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
                  Sanctioned Engagements
                </span>
                <div className="flex flex-col gap-1.5 pt-1">
                  {talent.sanctionedEngagements.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center gap-2.5 p-2 rounded-[0.5rem] bg-surface-container-lowest/60"
                    >
                      <span className="flex items-center justify-center w-6 h-6 rounded-full bg-secondary/15 text-secondary shrink-0">
                        <span className="material-symbols-outlined text-[14px]">{item.icon}</span>
                      </span>
                      <span className="font-body-sm text-body-sm text-on-surface font-semibold">
                        {item.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </GlassCard>

            <GlassCard
              surface="1"
              className="rounded-[0.75rem] bg-surface-container-lowest/60 p-space-md shadow-sm flex items-center justify-between"
            >
              <div className="flex items-center gap-space-sm">
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary shrink-0">
                  <span className="material-symbols-outlined text-2xl">shield_locked</span>
                </div>
                <div className="flex flex-col">
                  <span className="font-label-md text-label-md text-primary font-bold">
                    {talent.agencyClearanceTitle}
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    {talent.agencyClearanceSubtitle}
                  </span>
                </div>
              </div>
              <span className="font-label-caps text-label-caps text-secondary font-bold uppercase text-right">
                Escrow Locked
              </span>
            </GlassCard>

            {/* Past Events & Portfolio Gallery */}
            <GlassCard
              surface="1"
              className="rounded-[1rem] bg-surface-container-lowest/80 p-space-lg shadow-md space-y-space-sm"
            >
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold block">
                    Verified Showcase
                  </span>
                  <h3 className="font-headline-sm text-headline-sm text-primary font-bold">
                    Past Events &amp; Portfolio
                  </h3>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-primary-fixed text-on-primary-fixed font-label-caps text-[10px] font-bold">
                  {talent.isFallbackMock ? talent.completedCalls : talent.completedBookingsCount} Completed
                </span>
              </div>

              {talent.portfolioItems.length === 0 ? (
                <p className="font-body-sm text-xs text-on-surface-variant">
                  No past event photos published yet. Check back after upcoming sanctioned appearances.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {talent.portfolioItems.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-[0.75rem] overflow-hidden border border-outline-variant/20 bg-surface-container-low/70"
                    >
                      <InitialsCover
                        name={item.title || talent.displayName}
                        imageUrl={item.imageUrl}
                        className="h-32 w-full"
                        initialsClassName="text-2xl"
                      />
                      <div className="p-2.5 space-y-0.5">
                        <p className="font-label-md text-xs font-bold text-on-surface line-clamp-1">
                          {item.title || 'Verified Appearance'}
                        </p>
                        <p className="text-[11px] text-on-surface-variant line-clamp-1">
                          {[item.eventType, item.location, item.eventDate].filter(Boolean).join(' • ') ||
                            'Official Showcase'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>
          </div>

          {/* RIGHT COLUMN: Interactive High-Gloss Booking Modal Container (7 Columns) */}
          <div className="lg:col-span-7 flex flex-col gap-space-md">
            <GlassCard
              surface="2"
              className="rounded-[1rem] bg-surface-container-lowest/90 shadow-2xl p-space-md md:p-space-xl"
            >
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-secondary-container via-secondary to-primary-container" />

              <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-xs pb-space-md">
                <div className="flex flex-col">
                  <div className="flex items-center gap-2">
                    <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
                      Direct Reservation Protocol
                    </span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed font-label-caps text-label-caps font-bold">
                      VIP VIP-10
                    </span>
                  </div>
                  <h2 className="font-headline-md text-headline-md text-primary font-bold tracking-tight">
                    Reserve 10-Minute Private Interaction
                  </h2>
                </div>

                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container text-on-surface font-label-caps text-label-caps font-bold shadow-sm self-start md:self-auto">
                  <span className="w-2 h-2 rounded-full bg-error animate-pulse" />
                  <span>
                    Requests Left Today:{' '}
                    <span className="text-primary font-bold">1 of 2 Allowed</span>
                  </span>
                </div>
              </div>

              {bookingError && (
                <div className="mb-space-md p-space-sm rounded-[0.75rem] bg-error-container text-on-error-container font-body-sm text-body-sm">
                  {bookingError}
                </div>
              )}

              <form className="flex flex-col gap-space-lg" onSubmit={handleSubmit}>
                {/* STEP 1: Primary 4-Service Selector & Service-Specific Configuration */}
                <div className="flex flex-col gap-space-sm">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="font-label-md text-label-md text-on-surface font-bold flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full bg-secondary/15 text-secondary flex items-center justify-center font-label-caps text-label-caps">
                        1
                      </span>
                      Select Celebrity Service Offering
                    </label>
                    <span className="font-label-caps text-label-caps text-secondary font-semibold">
                      {dynamicPricing.isQuoteBased
                        ? 'Formal Quote Mandate'
                        : 'Fixed Honorarium • Accept-First'}
                    </span>
                  </div>

                  {/* 4 Canonical Service Offerings */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-xs pt-1">
                    {CANONICAL_SERVICE_ORDER.map((svcMeta) => {
                      const offering = enabledOfferingMap.get(svcMeta.code);
                      const isAvailable = Boolean(offering) || (talent.isFallbackMock && svcMeta.code === 'personal_video_shoutout');
                      const isSelected = selectedServiceCode === svcMeta.code;
                      const previewPrice = offering
                        ? svcMeta.pricingMode === 'fixed'
                          ? formatInr(offering.personalBaseInr ?? talent.rateAmountInr)
                          : `From ${formatInr(offering.startingGuideInr ?? talent.rateAmountInr)}`
                        : talent.isFallbackMock && svcMeta.code === 'personal_video_shoutout'
                          ? talent.rateInrFormatted
                          : 'Not Enabled';

                      return (
                        <button
                          key={svcMeta.code}
                          type="button"
                          disabled={!isAvailable}
                          onClick={() => {
                            if (!isAvailable) return;
                            setSelectedServiceState(svcMeta.code);
                            setBookingError(null);
                          }}
                          className={`p-space-sm rounded-[0.75rem] text-left transition-all border flex items-start gap-3 ${
                            !isAvailable
                              ? 'bg-surface-container/35 border-outline-variant/20 text-on-surface-variant/50 cursor-not-allowed'
                              : isSelected
                                ? 'bg-primary-container text-white border-primary shadow-md'
                                : 'bg-surface-container-low text-on-surface border-outline-variant/20 hover:bg-surface-container shadow-sm'
                          }`}
                        >
                          <div
                            className={`w-10 h-10 rounded-[0.6rem] flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'bg-white/15 text-secondary-fixed'
                                : isAvailable
                                  ? 'bg-secondary-fixed/50 text-secondary'
                                  : 'bg-surface-container text-on-surface-variant/50'
                            }`}
                          >
                            <span className="material-symbols-outlined text-xl">{svcMeta.icon}</span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-label-md text-sm font-bold leading-tight truncate">
                                {svcMeta.title}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 mt-1">
                              <span
                                className={`font-label-caps text-[10px] uppercase font-bold ${
                                  isSelected
                                    ? 'text-secondary-fixed'
                                    : isAvailable
                                      ? 'text-primary'
                                      : 'text-on-surface-variant/60'
                                }`}
                              >
                                {isAvailable ? previewPrice : 'Disabled by Talent'}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                  isSelected
                                    ? 'bg-white/20 text-white'
                                    : isAvailable
                                      ? 'bg-surface-container-lowest text-on-surface-variant'
                                      : 'bg-surface-container/70 text-on-surface-variant/60'
                                }`}
                              >
                                {svcMeta.badgeLabel}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Step 1B: Conditional Service-Specific Sub-Options */}
                  {selectedServiceCode === 'personal_video_shoutout' && (
                    <div className="p-space-sm rounded-[0.85rem] bg-surface-container-low/75 space-y-3 border border-outline-variant/20">
                      <div className="flex items-center justify-between">
                        <span className="font-label-caps text-label-caps uppercase font-bold text-on-surface-variant">
                          Shoutout Occasion &amp; License Options
                        </span>
                        <span className="font-label-caps text-[10px] text-primary font-bold">
                          SLA {activeOffering?.defaultDeliveryHours ?? 72}h
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-xs">
                        {PURPOSE_OPTIONS.map((option) => {
                          const isSelected = purpose === option.value;
                          return (
                            <label key={option.value} className="cursor-pointer group">
                              <input
                                checked={isSelected}
                                className="sr-only"
                                name="booking_intent"
                                type="radio"
                                value={option.value}
                                onChange={() => setPurpose(option.value)}
                              />
                              <div
                                className={`h-full flex flex-col items-center justify-center p-space-sm rounded-[0.75rem] transition-all text-center ${
                                  isSelected
                                    ? 'bg-primary text-white shadow-md'
                                    : 'bg-surface-container-lowest text-on-surface shadow-sm group-hover:bg-surface-container'
                                }`}
                              >
                                <span
                                  className={`material-symbols-outlined text-2xl mb-1 ${
                                    isSelected ? 'text-secondary-fixed' : 'text-secondary'
                                  }`}
                                >
                                  {option.icon}
                                </span>
                                <span className="font-label-md text-label-md font-bold leading-tight">
                                  {option.title}
                                </span>
                                <span
                                  className={`font-label-caps text-label-caps mt-1 ${
                                    isSelected ? 'text-on-primary/80' : 'text-on-surface-variant'
                                  }`}
                                >
                                  {option.subtitle}
                                </span>
                              </div>
                            </label>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        <div className="flex items-center gap-2 bg-surface-container-lowest rounded-[0.75rem] p-2.5 border border-outline-variant/20">
                          <button
                            type="button"
                            onClick={() => setLicenseType('personal')}
                            className={`flex-1 py-2 px-3 rounded-[0.55rem] text-xs font-bold transition-all ${
                              dynamicPricing.effectiveLicense === 'personal'
                                ? 'bg-primary text-white shadow-sm'
                                : 'text-on-surface-variant hover:bg-surface-container'
                            }`}
                          >
                            Personal ({formatInr(activeOffering?.personalBaseInr ?? talent.rateAmountInr)})
                          </button>
                          {activeOffering?.commercialLicenseEnabled ? (
                            <button
                              type="button"
                              onClick={() => setLicenseType('commercial')}
                              className={`flex-1 py-2 px-3 rounded-[0.55rem] text-xs font-bold transition-all ${
                                dynamicPricing.effectiveLicense === 'commercial'
                                  ? 'bg-secondary text-white shadow-sm'
                                  : 'text-on-surface-variant hover:bg-surface-container'
                              }`}
                            >
                              Commercial (
                              {formatInr(
                                activeOffering.commercialBaseInr ??
                                  activeOffering.personalBaseInr ??
                                  talent.rateAmountInr,
                              )}
                              )
                            </button>
                          ) : (
                            <span className="px-2 text-[10px] font-bold text-on-surface-variant/70">
                              Personal Only
                            </span>
                          )}
                        </div>

                        <label
                          className={`flex items-center justify-between gap-2 p-2.5 rounded-[0.75rem] border transition-all ${
                            activeOffering?.expressEnabled
                              ? expressDelivery
                                ? 'bg-secondary-fixed/50 border-secondary text-on-secondary-fixed cursor-pointer'
                                : 'bg-surface-container-lowest border-outline-variant/20 text-on-surface cursor-pointer'
                              : 'bg-surface-container/40 border-outline-variant/15 text-on-surface-variant/55 cursor-not-allowed'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              disabled={!activeOffering?.expressEnabled}
                              checked={Boolean(activeOffering?.expressEnabled && expressDelivery)}
                              onChange={(e) => setExpressDelivery(e.target.checked)}
                              className="h-4 w-4 accent-primary"
                            />
                            <div>
                              <span className="block text-xs font-bold">
                                Express {activeOffering?.expressDeliveryHours ?? 24}h Delivery
                              </span>
                              <span className="block text-[10px] opacity-80">
                                {activeOffering?.expressEnabled
                                  ? `+${formatInr(activeOffering.expressSurchargeInr ?? 0)} priority turnaround`
                                  : 'Express delivery not offered'}
                              </span>
                            </div>
                          </div>
                        </label>
                      </div>

                      {dynamicPricing.effectiveLicense === 'commercial' && (
                        <div>
                          <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                            Commercial License Usage Scope
                          </label>
                          <input
                            type="text"
                            value={commercialBrief}
                            onChange={(e) => setCommercialBrief(e.target.value)}
                            placeholder="Company name, campaign usage channels, and duration..."
                            className="w-full rounded-[0.65rem] bg-surface-container-lowest px-3 py-2 text-xs text-on-surface border border-outline-variant/30 focus:outline-none focus:ring-2 focus:ring-secondary"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {selectedServiceCode === 'social_media_promotion' && (
                    <div className="p-space-sm rounded-[0.85rem] bg-surface-container-low/75 space-y-3 border border-outline-variant/20">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="font-label-caps text-label-caps uppercase font-bold text-primary">
                          Creator Mandate Details (Quote Guide: {formatInr(dynamicPricing.guideInr)})
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
                            Platform
                          </label>
                          <select
                            value={promoPlatform}
                            onChange={(e) => setPromoPlatform(e.target.value)}
                            className="w-full rounded-[0.65rem] bg-surface-container-lowest px-3 py-2 text-xs font-semibold text-on-surface border border-outline-variant/30"
                          >
                            <option value="Instagram">Instagram</option>
                            <option value="YouTube">YouTube</option>
                            <option value="X / Twitter">X / Twitter</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
                            Deliverable Format
                          </label>
                          <select
                            value={promoFormat}
                            onChange={(e) => setPromoFormat(e.target.value)}
                            className="w-full rounded-[0.65rem] bg-surface-container-lowest px-3 py-2 text-xs font-semibold text-on-surface border border-outline-variant/30"
                          >
                            <option value="Reel / Short">Reel / Short</option>
                            <option value="Dedicated Post">Dedicated Post</option>
                            <option value="Story Mention">Story Mention</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
                            Proposed Budget (INR)
                          </label>
                          <input
                            type="number"
                            min={1000}
                            value={promoBudgetInr}
                            onChange={(e) => setPromoBudgetInr(e.target.value)}
                            placeholder={String(dynamicPricing.guideInr)}
                            className="w-full rounded-[0.65rem] bg-surface-container-lowest px-3 py-2 text-xs font-semibold text-on-surface border border-outline-variant/30"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
                          Campaign Objective &amp; Product Details
                        </label>
                        <input
                          type="text"
                          value={promoObjective}
                          onChange={(e) => setPromoObjective(e.target.value)}
                          placeholder="Product launch teaser, brand handle tags, key talking points..."
                          className="w-full rounded-[0.65rem] bg-surface-container-lowest px-3 py-2 text-xs text-on-surface border border-outline-variant/30"
                        />
                      </div>
                      <label className="flex items-start gap-2.5 p-2.5 rounded-[0.65rem] bg-secondary-fixed/40 border border-secondary/30 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={promoNoGuarantee}
                          onChange={(e) => setPromoNoGuarantee(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-primary"
                        />
                        <span className="text-xs text-on-secondary-fixed leading-relaxed">
                          <strong>No-Guarantee Acknowledgment:</strong> Sponsored posts commit strictly to agreed creative publication without guaranteed views, likes, conversions, or algorithmic ROI.
                        </span>
                      </label>
                    </div>
                  )}

                  {selectedServiceCode === 'brand_endorsement' && (
                    <div className="p-space-sm rounded-[0.85rem] bg-surface-container-low/75 space-y-3 border border-outline-variant/20">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="font-label-caps text-label-caps uppercase font-bold text-primary">
                          Multi-Milestone Endorsement (Starting Guide: {formatInr(dynamicPricing.guideInr)})
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
                            Campaign Term
                          </label>
                          <select
                            value={endorsementScope}
                            onChange={(e) => setEndorsementScope(e.target.value)}
                            className="w-full rounded-[0.65rem] bg-surface-container-lowest px-3 py-2 text-xs font-semibold text-on-surface border border-outline-variant/30"
                          >
                            <option value="3-Month Digital">3-Month Digital</option>
                            <option value="6-Month Omnichannel">6-Month Omnichannel</option>
                            <option value="12-Month Ambassador">12-Month Ambassador</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
                            Usage Rights
                          </label>
                          <input
                            type="text"
                            value={endorsementUsageRights}
                            onChange={(e) => setEndorsementUsageRights(e.target.value)}
                            className="w-full rounded-[0.65rem] bg-surface-container-lowest px-3 py-2 text-xs font-semibold text-on-surface border border-outline-variant/30"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
                            Proposed Retainer (INR)
                          </label>
                          <input
                            type="number"
                            min={10000}
                            value={endorsementBudgetInr}
                            onChange={(e) => setEndorsementBudgetInr(e.target.value)}
                            placeholder={String(dynamicPricing.guideInr)}
                            className="w-full rounded-[0.65rem] bg-surface-container-lowest px-3 py-2 text-xs font-semibold text-on-surface border border-outline-variant/30"
                          />
                        </div>
                      </div>
                      <div className="p-2.5 rounded-[0.65rem] bg-surface-container-lowest border border-outline-variant/25">
                        <span className="block text-[10px] font-bold uppercase text-secondary">
                          Escrow Milestone Structure Preview
                        </span>
                        <p className="text-xs font-medium text-on-surface mt-0.5">
                          {activeOffering?.milestoneTemplate ||
                            '30% Signing Milestone • 40% Shoot Production • 30% Campaign Launch'}
                        </p>
                      </div>
                    </div>
                  )}

                  {selectedServiceCode === 'live_appearance_event' && (
                    <div className="p-space-sm rounded-[0.85rem] bg-surface-container-low/75 space-y-3 border border-outline-variant/20">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="font-label-caps text-label-caps uppercase font-bold text-primary">
                          Live Appearance &amp; Keynote (Guide: {formatInr(dynamicPricing.guideInr)})
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-surface-container-lowest text-[10px] font-bold text-on-surface-variant">
                          {activeOffering?.eventTimezone || 'Asia/Kolkata (IST)'} · Guide{' '}
                          {activeOffering?.guideDurationMinutes ?? 90} mins
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setLiveEventMode('online');
                            setLiveEventDurationMinutes(60);
                          }}
                          className={`p-2.5 rounded-[0.65rem] border text-left transition-all ${
                            liveEventMode === 'online'
                              ? 'bg-primary text-white border-primary shadow-sm'
                              : 'bg-surface-container-lowest text-on-surface border-outline-variant/25'
                          }`}
                        >
                          <span className="block text-xs font-bold">Online Keynote / Interactive</span>
                          <span className="block text-[10px] opacity-80">
                            Virtual 1 hr (60 mins) appearance
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLiveEventMode('offline');
                            if (liveEventDurationMinutes < 120) {
                              setLiveEventDurationMinutes(180);
                            }
                          }}
                          className={`p-2.5 rounded-[0.65rem] border text-left transition-all ${
                            liveEventMode === 'offline'
                              ? 'bg-primary text-white border-primary shadow-sm'
                              : 'bg-surface-container-lowest text-on-surface border-outline-variant/25'
                          }`}
                        >
                          <span className="block text-xs font-bold">Offline In-Person Appearance</span>
                          <span className="block text-[10px] opacity-80">
                            2–5 hrs venue mandate + security protocol
                          </span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
                            Duration
                          </label>
                          {liveEventMode === 'online' ? (
                            <select
                              value={liveEventDurationMinutes}
                              onChange={(e) => setLiveEventDurationMinutes(Number(e.target.value))}
                              className="w-full rounded-[0.65rem] bg-surface-container-lowest px-3 py-2 text-xs font-semibold text-on-surface border border-outline-variant/30"
                            >
                              <option value={60}>1 Hour (60 mins)</option>
                              <option value={90}>1.5 Hours (90 mins)</option>
                              <option value={120}>2 Hours (120 mins)</option>
                            </select>
                          ) : (
                            <select
                              value={liveEventDurationMinutes}
                              onChange={(e) => setLiveEventDurationMinutes(Number(e.target.value))}
                              className="w-full rounded-[0.65rem] bg-surface-container-lowest px-3 py-2 text-xs font-semibold text-on-surface border border-outline-variant/30"
                            >
                              <option value={120}>2 Hours (120 mins)</option>
                              <option value={180}>3 Hours (180 mins)</option>
                              <option value={240}>4 Hours (240 mins)</option>
                              <option value={300}>5 Hours (300 mins)</option>
                            </select>
                          )}
                        </div>
                        {liveEventMode === 'offline' ? (
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
                              City &amp; Venue Location *
                            </label>
                            <input
                              type="text"
                              value={liveEventLocation}
                              onChange={(e) => setLiveEventLocation(e.target.value)}
                              placeholder="e.g. Taj Krishna, Hyderabad"
                              className="w-full rounded-[0.65rem] bg-surface-container-lowest px-3 py-2 text-xs font-semibold text-on-surface border border-outline-variant/30"
                            />
                          </div>
                        ) : (
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
                              Deliverables Summary
                            </label>
                            <input
                              type="text"
                              value={liveEventDeliverables}
                              onChange={(e) => setLiveEventDeliverables(e.target.value)}
                              placeholder="Keynote + Q&A moderation"
                              className="w-full rounded-[0.65rem] bg-surface-container-lowest px-3 py-2 text-xs text-on-surface border border-outline-variant/30"
                            />
                          </div>
                        )}
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
                            Proposed Fee (INR)
                          </label>
                          <input
                            type="number"
                            min={10000}
                            value={liveEventBudgetInr}
                            onChange={(e) => setLiveEventBudgetInr(e.target.value)}
                            placeholder={String(dynamicPricing.baseInr)}
                            className="w-full rounded-[0.65rem] bg-surface-container-lowest px-3 py-2 text-xs font-semibold text-on-surface border border-outline-variant/30"
                          />
                        </div>
                      </div>
                      {liveEventMode === 'offline' && (
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
                            On-Site Program &amp; Protocol Notes
                          </label>
                          <input
                            type="text"
                            value={liveEventDeliverables}
                            onChange={(e) => setLiveEventDeliverables(e.target.value)}
                            placeholder="Ribbon cutting, stage keynote, meet & greet expectations..."
                            className="w-full rounded-[0.65rem] bg-surface-container-lowest px-3 py-2 text-xs text-on-surface border border-outline-variant/30"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* STEP 2: Real Published Next-Week Calendar & Slot Selection */}
                <div className="flex flex-col gap-space-xs">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="font-label-md text-label-md text-on-surface font-bold flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full bg-secondary/15 text-secondary flex items-center justify-center font-label-caps text-label-caps">
                        2
                      </span>
                      {dynamicPricing.isQuoteBased
                        ? 'Preferred Window (Optional for Quote)'
                        : 'Select Date & Availability Slot'}
                    </label>
                    <span className="font-label-caps text-label-caps text-primary font-bold">
                      Bookable Window ({nextWeekWindow.label})
                    </span>
                  </div>

                  {loadingAvailability ? (
                    <div className="p-4 rounded-[0.75rem] bg-surface-container-low text-xs text-on-surface-variant">
                      Checking live calendar &amp; blackout schedule...
                    </div>
                  ) : talent.isFallbackMock ? (
                    <div className="p-4 rounded-[0.75rem] bg-surface-container-low text-xs text-on-surface-variant">
                      Next week&apos;s availability has not been published yet.
                    </div>
                  ) : !hasAnyPublishedNextWeekSlots ? (
                    <div className="p-4 rounded-[0.75rem] bg-secondary-fixed/40 border border-secondary/30 text-sm font-medium text-on-secondary-fixed">
                      Next week&apos;s availability has not been published yet.
                    </div>
                  ) : (
                    <>
                      {/* Next-Week Monday-Sunday Quick Picker */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-1.5">
                        {nextWeekDates.map((dayEntry) => {
                          const hasOpen = dayEntry.slots.length > 0 && !dayEntry.isBlocked;
                          const isSelected = activeDateIso === dayEntry.dateIso;
                          const dt = new Date(`${dayEntry.dateIso}T12:00:00Z`);
                          const dayShort = dt.toLocaleDateString('en-US', {
                            timeZone: 'UTC',
                            weekday: 'short',
                          });
                          const dayNum = dt.toLocaleDateString('en-US', {
                            timeZone: 'UTC',
                            day: '2-digit',
                            month: 'short',
                          });

                          return (
                            <button
                              key={dayEntry.dateIso}
                              type="button"
                              disabled={!hasOpen}
                              title={
                                hasOpen
                                  ? `${dayEntry.slots.length} open slot(s)`
                                  : dayEntry.reason || 'No availability on this date'
                              }
                              onClick={() => {
                                setSelectedDateIso(dayEntry.dateIso);
                                if (dayEntry.slots[0]) {
                                  setSelectedSlotRange({
                                    start: dayEntry.slots[0].startTimeLocal,
                                    end: dayEntry.slots[0].endTimeLocal,
                                  });
                                }
                              }}
                              className={`p-2 rounded-[0.65rem] border text-left transition-all ${
                                !hasOpen
                                  ? 'bg-surface-container/40 border-outline-variant/20 text-on-surface-variant/50 cursor-not-allowed'
                                  : isSelected
                                    ? 'bg-primary text-white border-primary shadow-md'
                                    : 'bg-primary-fixed/50 border-primary/25 text-primary hover:bg-primary-fixed'
                              }`}
                            >
                              <span className="block text-[10px] font-bold uppercase opacity-80">
                                {dayShort}
                              </span>
                              <span className="block text-xs font-bold">{dayNum}</span>
                              <span className="block text-[9px] font-bold mt-1 truncate">
                                {dayEntry.isBlocked
                                  ? 'Blocked'
                                  : hasOpen
                                    ? `${dayEntry.slots.length} open`
                                    : 'No availability'}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Month Calendar View (Past dates, today & non-published dates disabled) */}
                      <div className="p-3 rounded-[0.75rem] bg-surface-container-low/80 space-y-2 shadow-inner">
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() =>
                              setCalendarMonth((prev) =>
                                prev.month === 0
                                  ? { year: prev.year - 1, month: 11 }
                                  : { year: prev.year, month: prev.month - 1 },
                              )
                            }
                            className="px-2.5 py-1 rounded-full bg-surface-container-lowest text-xs font-bold text-primary shadow-sm"
                          >
                            ←
                          </button>
                          <span className="font-label-md text-sm font-bold text-primary">
                            {new Date(calendarMonth.year, calendarMonth.month, 1).toLocaleDateString(
                              'en-IN',
                              { month: 'long', year: 'numeric' },
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setCalendarMonth((prev) =>
                                prev.month === 11
                                  ? { year: prev.year + 1, month: 0 }
                                  : { year: prev.year, month: prev.month + 1 },
                              )
                            }
                            className="px-2.5 py-1 rounded-full bg-surface-container-lowest text-xs font-bold text-primary shadow-sm"
                          >
                            →
                          </button>
                        </div>
                        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-on-surface-variant">
                          {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                            <div key={d}>{d}</div>
                          ))}
                        </div>
                        <div className="grid grid-cols-7 gap-1">
                          {monthCells.map((cell, idx) => {
                            if (!cell) return <div key={`blank-${idx}`} />;
                            const entry = dateAvailabilityMap.get(cell);
                            const inWindow = isDateWithinNextWeek(cell, nextWeekWindow);
                            const isOpen = Boolean(inWindow && entry && !entry.isBlocked && entry.slots.length > 0);
                            const isSelected = cell === activeDateIso && isOpen;

                            return (
                              <button
                                key={cell}
                                type="button"
                                disabled={!isOpen}
                                title={
                                  !inWindow
                                    ? 'Bookings only open for published next-week dates'
                                    : entry?.isBlocked || !entry?.slots.length
                                      ? 'No availability on this date'
                                      : `${entry.slots.length} slot(s) available`
                                }
                                onClick={() => {
                                  if (!isOpen || !entry) return;
                                  setSelectedDateIso(cell);
                                  if (entry.slots[0]) {
                                    setSelectedSlotRange({
                                      start: entry.slots[0].startTimeLocal,
                                      end: entry.slots[0].endTimeLocal,
                                    });
                                  }
                                }}
                                className={`py-1.5 rounded-[0.45rem] text-xs font-semibold relative transition-all ${
                                  !isOpen
                                    ? 'bg-surface-container/40 text-on-surface-variant/40 cursor-not-allowed'
                                    : isSelected
                                      ? 'bg-primary text-white shadow-sm'
                                      : 'bg-primary-fixed/60 text-primary hover:bg-primary-fixed'
                                }`}
                              >
                                {Number(cell.slice(-2))}
                                {isOpen && !isSelected && (
                                  <span className="block w-1.5 h-1.5 rounded-full bg-secondary mx-auto mt-0.5" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {realSlotsForSelectedDate.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {realSlotsForSelectedDate.map((slot) => {
                            const isSelected =
                              activeSlot?.startTimeLocal === slot.startTimeLocal &&
                              activeSlot?.endTimeLocal === slot.endTimeLocal;
                            return (
                              <label key={`${slot.ruleId}-${slot.startTimeLocal}`} className="cursor-pointer">
                                <input
                                  checked={isSelected}
                                  className="sr-only"
                                  name="time_slot"
                                  type="radio"
                                  value={`${slot.startTimeLocal}-${slot.endTimeLocal}`}
                                  onChange={() => {
                                    setSelectedSlotRange({
                                      start: slot.startTimeLocal,
                                      end: slot.endTimeLocal,
                                    });
                                    if (selectedServiceCode === 'live_appearance_event') {
                                      if (slot.appearanceType === 'offline') {
                                        setLiveEventMode('offline');
                                        setLiveEventDurationMinutes(
                                          Math.min(300, Math.max(120, slot.durationMinutes || 120)),
                                        );
                                        if (slot.location) {
                                          setLiveEventLocation(slot.location);
                                        }
                                      } else {
                                        setLiveEventMode('online');
                                        setLiveEventDurationMinutes(slot.durationMinutes || 60);
                                      }
                                    }
                                  }}
                                />
                                <div
                                  className={`p-2.5 rounded-[0.5rem] transition-all text-left shadow-sm border ${
                                    isSelected
                                      ? 'bg-primary-container text-white border-primary shadow-md'
                                      : 'bg-surface-container-low text-on-surface border-transparent hover:bg-surface-container'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-label-md text-xs font-bold">
                                      {slot.label}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed text-[10px] font-bold uppercase">
                                      {slot.appearanceType} · {formatDurationLabel(slot.durationMinutes)}
                                    </span>
                                  </div>
                                  {slot.location && (
                                    <p className="text-[11px] opacity-85 mt-1 truncate">
                                      Location: {slot.location}
                                    </p>
                                  )}
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="p-3 rounded-[0.5rem] bg-error-container/40 text-xs font-semibold text-on-error-container">
                          No availability on this date
                        </p>
                      )}
                    </>
                  )}
                </div>

                {/* STEP 3: Personalized Directives & Recipient */}
                <div className="flex flex-col gap-space-xs">
                  <div className="flex items-center justify-between">
                    <label
                      className="font-label-md text-label-md text-on-surface font-bold flex items-center gap-1.5"
                      htmlFor="booking-directives"
                    >
                      <span className="w-5 h-5 rounded-full bg-secondary/15 text-secondary flex items-center justify-center font-label-caps text-label-caps">
                        3
                      </span>
                      Personalized Wish &amp; Directives for {talent.displayName}
                    </label>
                    <span className="font-label-caps text-label-caps text-on-surface-variant">
                      {directives.length} / 500 chars
                    </span>
                  </div>

                  <input
                    type="text"
                    aria-label="Recipient name"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Recipient Name (e.g. Srinivas Rao)"
                    className="w-full rounded-[0.75rem] bg-surface-container-lowest/80 px-space-sm py-2.5 font-body-sm text-body-sm text-on-surface placeholder:text-outline/70 focus:outline-none focus:ring-2 focus:ring-secondary shadow-inner"
                  />

                  <div className="relative">
                    <textarea
                      className="w-full rounded-[0.75rem] bg-surface-container-lowest/80 p-space-sm font-body-md text-body-md text-on-surface placeholder:text-outline/70 focus:outline-none focus:ring-2 focus:ring-secondary focus:bg-surface-container-lowest transition-all shadow-inner resize-none leading-relaxed"
                      id="booking-directives"
                      maxLength={500}
                      rows={4}
                      value={directives}
                      onChange={(e) => setDirectives(e.target.value)}
                    />
                    <div className="absolute bottom-2.5 right-3 flex items-center gap-1 text-secondary pointer-events-none">
                      <span className="material-symbols-outlined text-[16px]">verified</span>
                      <span className="font-label-caps text-label-caps font-bold">
                        Pre-screened Prompt
                      </span>
                    </div>
                  </div>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    Directives are strictly vetted by {talent.displayName}&apos;s protocol managers
                    2 hours before the session.
                  </p>
                </div>

                {/* STEP 4: Reference Materials */}
                <div className="flex flex-col gap-space-xs">
                  <div className="font-label-md text-label-md text-on-surface font-bold flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full bg-secondary/15 text-secondary flex items-center justify-center font-label-caps text-label-caps">
                        4
                      </span>
                      Name Pronunciation &amp; Reference Photo (Optional)
                    </span>
                    <span className="font-label-caps text-label-caps text-on-surface-variant">
                      Max 15MB
                    </span>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*,image/*"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    className="p-space-sm rounded-[0.75rem] bg-surface-container-low/60 hover:bg-surface-container-low transition-colors shadow-sm cursor-pointer flex items-center justify-between gap-space-sm"
                  >
                    <div className="flex items-center gap-space-sm">
                      <div className="w-10 h-10 rounded-full bg-surface-container-lowest flex items-center justify-center text-secondary shadow-sm">
                        <span className="material-symbols-outlined text-xl">mic</span>
                      </div>
                      <div className="flex flex-col">
                        <span className="font-label-md text-label-md text-on-surface font-semibold">
                          {uploadedFileName
                            ? `Attached: ${uploadedFileName}`
                            : 'Record Audio / Attach Family Photo'}
                        </span>
                        <span className="font-body-sm text-body-sm text-on-surface-variant">
                          Helps Superstar pronounce names correctly in Telugu/English
                        </span>
                      </div>
                    </div>
                    <button
                      className="px-3 py-1.5 rounded-full bg-surface-container-lowest hover:bg-surface-container text-primary font-label-caps text-label-caps font-bold uppercase shadow-sm transition-colors shrink-0"
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputRef.current?.click();
                      }}
                    >
                      Upload File
                    </button>
                  </div>
                </div>

                {/* Escrow Cost Ledger Breakdown */}
                <div className="p-space-md rounded-[0.75rem] bg-surface-container/70 shadow-inner flex flex-col gap-space-xs">
                  {dynamicPricing.isQuoteBased ? (
                    <>
                      <div className="flex items-center justify-between font-body-sm text-body-sm text-on-surface-variant">
                        <span>Starting Quote Guide</span>
                        <span className="font-semibold text-on-surface">
                          {formatInr(dynamicPricing.guideInr)} INR
                        </span>
                      </div>
                      <div className="flex items-center justify-between font-body-sm text-body-sm text-on-surface-variant">
                        <span>Proposed Offer ({dynamicPricing.unitLabel})</span>
                        <span className="font-semibold text-primary">
                          {formatInr(dynamicPricing.effectiveInr)} INR
                        </span>
                      </div>
                      <div className="flex items-center justify-between font-body-sm text-body-sm text-on-surface-variant">
                        <span>Celebrityforme 256-Bit Escrow Vault</span>
                        <span className="text-secondary font-bold">Activated on Quote Accept</span>
                      </div>
                      <div className="pt-space-xs mt-space-xs flex items-center justify-between">
                        <div className="flex flex-col">
                          <span className="font-headline-sm text-headline-sm text-primary font-bold">
                            Formal Quote Request
                          </span>
                          <span className="font-label-caps text-label-caps text-on-surface-variant">
                            Zero charge until celebrity sends final quote &amp; you approve
                          </span>
                        </div>
                        <div className="flex flex-col items-end">
                          <span className="font-headline-lg text-headline-lg text-primary font-bold">
                            {formatInr(dynamicPricing.effectiveInr)}
                          </span>
                          <span className="font-label-caps text-label-caps text-secondary uppercase font-bold">
                            Quote Guide / Offer
                          </span>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between font-body-sm text-body-sm text-on-surface-variant">
                        <span>
                          {dynamicPricing.effectiveLicense === 'commercial'
                            ? 'Commercial Shoutout License Base'
                            : 'Personal Video Shoutout Honorarium'}
                        </span>
                        <span className="font-semibold text-on-surface">
                          {formatInr(dynamicPricing.baseInr)} INR
                        </span>
                      </div>
                      {dynamicPricing.expressInr > 0 && (
                        <div className="flex items-center justify-between font-body-sm text-body-sm text-on-surface-variant">
                          <span>Express Priority Turnaround</span>
                          <span className="font-semibold text-secondary">
                            + {formatInr(dynamicPricing.expressInr)} INR
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between font-body-sm text-body-sm text-on-surface-variant">
                        <span className="flex items-center gap-1">
                          Celebrityforme 256-Bit Escrow Vault Protocol
                          <span className="material-symbols-outlined text-[14px] text-primary">
                            info
                          </span>
                        </span>
                        <span className="text-secondary font-bold">FREE (Waived)</span>
                      </div>
                      <div className="pt-space-xs mt-space-xs flex items-center justify-between">
                        <div className="flex flex-col">
                          <span className="font-headline-sm text-headline-sm text-primary font-bold">
                            Total Payable
                          </span>
                          <span className="font-label-caps text-label-caps text-on-surface-variant">
                            Full Escrow Protection Guaranteed
                          </span>
                        </div>
                        <div className="flex flex-col items-end">
                          <span className="font-headline-lg text-headline-lg text-primary font-bold">
                            {formatInr(dynamicPricing.effectiveInr)}
                          </span>
                          <span className="font-label-caps text-label-caps text-secondary uppercase font-bold">
                            Inclusive of all agency levies
                          </span>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Primary Action Button */}
                <div className="flex flex-col gap-space-xs">
                  <button
                    disabled={
                      Boolean(bookingProgress) ||
                      (!talent.isFallbackMock &&
                        !dynamicPricing.isQuoteBased &&
                        (!hasAnyPublishedNextWeekSlots || !activeSlot))
                    }
                    className="w-full py-4 px-6 rounded-full bg-gradient-to-r from-primary-container via-primary to-primary-container text-white font-label-lg text-label-lg font-bold shadow-xl hover:shadow-2xl hover:scale-[1.01] active:scale-[0.99] transition-all flex items-center justify-center gap-space-sm disabled:opacity-55 disabled:cursor-not-allowed"
                    type="submit"
                  >
                    <span className="material-symbols-outlined text-2xl text-secondary-fixed">
                      {dynamicPricing.isQuoteBased ? 'request_quote' : 'lock_clock'}
                    </span>
                    <span>
                      {bookingProgress
                        ? bookingProgress
                        : !isAuthenticated
                          ? 'Sign In & Submit Request'
                          : dynamicPricing.isQuoteBased
                            ? 'Request Formal Quote (No Payment Now)'
                            : isAcceptFirst
                              ? 'Submit Booking Request (No Payment Required Now)'
                              : 'Submit Booking Request'}
                    </span>
                    <span className="material-symbols-outlined text-xl">arrow_forward</span>
                  </button>
                  <div className="flex flex-wrap items-center justify-center gap-space-sm text-center pt-1">
                    <span className="flex items-center gap-1 font-label-caps text-label-caps text-on-surface-variant">
                      <span className="material-symbols-outlined text-[14px] text-primary">
                        lock
                      </span>
                      Encrypted Direct Escrow
                    </span>
                    <span className="w-1 h-1 rounded-full bg-outline-variant" />
                    <span className="flex items-center gap-1 font-label-caps text-label-caps text-on-surface-variant">
                      <span className="material-symbols-outlined text-[14px] text-secondary">
                        verified_user
                      </span>
                      Official Management Sign-off
                    </span>
                    <span className="w-1 h-1 rounded-full bg-outline-variant" />
                    <span className="flex items-center gap-1 font-label-caps text-label-caps text-on-surface-variant">
                      <span className="material-symbols-outlined text-[14px] text-primary">
                        replay
                      </span>
                      100% SLA Guarantee
                    </span>
                  </div>
                </div>
              </form>
            </GlassCard>
          </div>
        </div>

        {authToast && (
          <GlassCard
            surface="2"
            role="alert"
            className="fixed bottom-8 left-8 max-w-sm rounded-[1rem] bg-error-container text-on-error-container p-space-md shadow-2xl z-50 flex items-center gap-2.5 font-label-md text-sm font-bold"
          >
            <span className="material-symbols-outlined text-lg">lock</span>
            <span>{authToast}</span>
          </GlassCard>
        )}

        {/* Booking Confirmation Toast / Floating Feedback Drawer */}
        {dispatchedBooking && (
          <GlassCard
            surface="2"
            role="status"
            aria-live="polite"
            className="fixed bottom-8 right-8 max-w-md w-[calc(100%-2rem)] rounded-[1rem] bg-surface-container-lowest/95 shadow-2xl p-space-md z-50"
          >
            <div className="flex items-start gap-space-sm">
              <div className="w-10 h-10 rounded-full bg-primary flex items-center justify-center text-white flex-shrink-0 shadow-md">
                <span className="material-symbols-outlined text-2xl">check</span>
              </div>
              <div className="flex flex-col flex-1">
                <span className="font-label-caps text-label-caps uppercase tracking-wider text-secondary font-bold">
                  {dispatchedBooking.isQuoteRequest
                    ? `Quote Request Dispatched • ${dispatchedBooking.bookingReference}`
                    : `Booking Dispatched • ${dispatchedBooking.bookingReference}`}
                </span>
                <h4 className="font-headline-sm text-headline-sm text-primary font-bold">
                  {dispatchedBooking.isQuoteRequest
                    ? 'Quote Request Sent'
                    : dispatchedBooking.isAcceptFirst
                      ? 'Request Sent'
                      : `Hold Placed: ${dispatchedBooking.amountFormatted} INR`}
                </h4>
                <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">
                  {dispatchedBooking.isMockPreview ? (
                    <>
                      This 404 fallback profile is a visual preview. Book{' '}
                      <Link
                        href="/talent/dev-verified-star"
                        className="text-primary font-bold underline"
                      >
                        dev-verified-star
                      </Link>{' '}
                      to persist a live booking in PostgreSQL.
                    </>
                  ) : dispatchedBooking.isQuoteRequest ? (
                    <>
                      Quote request sent — celebrity will respond with a formal quote ({dispatchedBooking.amountFormatted} proposed guide).
                    </>
                  ) : dispatchedBooking.isAcceptFirst ? (
                    <>
                      Request sent to celebrity. You will be asked to pay only after the celebrity accepts.
                    </>
                  ) : (
                    <>
                      Current state:{' '}
                      <strong className="text-primary">{dispatchedBooking.status}</strong>.{' '}
                      {bookingProgress ?? 'Redirecting to live booking status...'}
                    </>
                  )}
                </p>
                <div className="flex items-center gap-space-xs mt-space-sm">
                  <button
                    type="button"
                    className="px-4 py-1.5 rounded-full bg-primary text-white font-label-md text-label-md font-bold shadow-sm"
                    onClick={() => setDispatchedBooking(null)}
                  >
                    Dismiss
                  </button>
                  <Link
                    className="px-4 py-1.5 rounded-full bg-surface-container text-on-surface font-label-md text-label-md font-bold"
                    href={
                      dispatchedBooking.isQuoteRequest
                        ? '/my-bookings'
                        : dispatchedBooking.isMockPreview
                          ? '/booking/cf-8812-mbabu/session'
                          : `/booking/${dispatchedBooking.id}`
                    }
                  >
                    {dispatchedBooking.isQuoteRequest ? 'View My Quotes' : 'View Booking Status'}
                  </Link>
                </div>
              </div>
            </div>
          </GlassCard>
        )}
      </div>
    </div>
  );
}
