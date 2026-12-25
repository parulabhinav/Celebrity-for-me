'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CelebrityShell } from '@/components/CelebrityShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { useAuth } from '@cfm/api/AuthContext';
import { apiClient } from '@cfm/api/apiClient';
import {
  listAccessibleTalentProfiles,
  upsertTalentOffering,
} from '@cfm/api/portal';
import { formatInr, type PublicTalentApiResponse } from '@cfm/api/mockTalents';

export default function PortalServicesPage() {
  const { isAuthenticated } = useAuth();

  const { data: profiles = [], isLoading: loadingProfiles } = useQuery({
    queryKey: ['portal-profiles'],
    queryFn: listAccessibleTalentProfiles,
    enabled: isAuthenticated,
    retry: false,
  });

  const primaryProfile = profiles.find((p) => p.isPrimary) ?? profiles[0];

  const { data: liveOfferings } = useQuery({
    queryKey: ['portal-public-offerings', primaryProfile?.slug],
    queryFn: async () => {
      if (!primaryProfile?.slug) return null;
      try {
        const res = await apiClient.get<PublicTalentApiResponse>(
          `/api/v1/discovery/talents/${encodeURIComponent(primaryProfile.slug)}`,
          { skipAuth: true },
        );
        return res.data.profile.offerings ?? [];
      } catch {
        return [];
      }
    },
    enabled: Boolean(primaryProfile?.slug),
    retry: false,
  });

  // 1. Personal Video Shoutout
  const [shoutoutEnabled, setShoutoutEnabled] = useState(true);
  const [shoutoutInr, setShoutoutInr] = useState(150000);
  const [shoutoutDeliveryHours, setShoutoutDeliveryHours] = useState(72);
  const [expressEnabled, setExpressEnabled] = useState(true);
  const [expressInr, setExpressInr] = useState(50000);
  const [expressHours, setExpressHours] = useState(24);
  const [commercialEnabled, setCommercialEnabled] = useState(true);
  const [commercialInr, setCommercialInr] = useState(350000);

  // 2. Social Media Promotion
  const [promoEnabled, setPromoEnabled] = useState(true);
  const [promoInr, setPromoInr] = useState(400000);
  const [promoAck, setPromoAck] = useState(true);

  // 3. Brand Endorsement
  const [endorseEnabled, setEndorseEnabled] = useState(true);
  const [endorseInr, setEndorseInr] = useState(2500000);
  const [endorseMilestones, setEndorseMilestones] = useState(
    '30% Signing Milestone • 40% Shoot Production • 30% Campaign Launch',
  );

  // 4. Live Appearance & Event
  const [eventEnabled, setEventEnabled] = useState(true);
  const [eventInr, setEventInr] = useState(1500000);
  const [eventTimezone, setEventTimezone] = useState('Asia/Kolkata');
  const [eventDurationMins, setEventDurationMins] = useState(90);

  const [savedBanner, setSavedBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (!liveOfferings || liveOfferings.length === 0) return;

    const findTier = (
      offering: NonNullable<PublicTalentApiResponse['profile']['offerings']>[number],
      tierType: string,
    ) => offering.pricingTiers?.find((t) => t.tierType === tierType)?.amountMinor;

    const s = liveOfferings.find((o) => o.serviceCode === 'personal_video_shoutout');
    if (s) {
      const base = findTier(s, 'shoutout_personal_base');
      const exp = findTier(s, 'shoutout_express_surcharge');
      const com = findTier(s, 'shoutout_commercial_base');
      if (base) setShoutoutInr(Math.round(base / 100));
      if (exp) setExpressInr(Math.round(exp / 100));
      if (com) setCommercialInr(Math.round(com / 100));
      if (s.defaultDeliveryHours) setShoutoutDeliveryHours(s.defaultDeliveryHours);
    }

    const p = liveOfferings.find((o) => o.serviceCode === 'social_media_promotion');
    if (p) {
      const base = findTier(p, 'quote_starting_guide');
      if (base) setPromoInr(Math.round(base / 100));
    }

    const b = liveOfferings.find((o) => o.serviceCode === 'brand_endorsement');
    if (b) {
      const base = findTier(b, 'quote_starting_guide');
      if (base) setEndorseInr(Math.round(base / 100));
      if (b.description) setEndorseMilestones(b.description);
    }

    const e = liveOfferings.find((o) => o.serviceCode === 'live_appearance_event');
    if (e) {
      const base = findTier(e, 'quote_starting_guide');
      if (base) setEventInr(Math.round(base / 100));
    }
  }, [liveOfferings]);

  const saveOfferingMutation = useMutation({
    mutationFn: async (serviceCode: string) => {
      if (!primaryProfile) throw new Error('No talent profile available');
      setSavedBanner(null);

      if (serviceCode === 'personal_video_shoutout') {
        const pricingTiers = [
          {
            tierType: 'shoutout_personal_base',
            amountMinor: Math.max(100, shoutoutInr) * 100,
            currency: 'INR',
          },
        ];
        if (expressEnabled) {
          pricingTiers.push({
            tierType: 'shoutout_express_surcharge',
            amountMinor: Math.max(0, expressInr) * 100,
            currency: 'INR',
          });
        }
        if (commercialEnabled) {
          pricingTiers.push({
            tierType: 'shoutout_commercial_base',
            amountMinor: Math.max(100, commercialInr) * 100,
            currency: 'INR',
          });
        }
        return upsertTalentOffering(primaryProfile.id, {
          serviceCode,
          isEnabled: shoutoutEnabled,
          description: 'Personalized 1-on-1 video message & bespoke celebration dedication.',
          defaultDeliveryHours: shoutoutDeliveryHours,
          expressEnabled,
          expressDeliveryHours: expressHours,
          commercialLicenseEnabled: commercialEnabled,
          pricingTiers,
        });
      }

      if (serviceCode === 'social_media_promotion') {
        if (!promoAck) {
          throw new Error(
            'Please acknowledge the non-guarantee engagement policy before saving Social Media Promotion.',
          );
        }
        return upsertTalentOffering(primaryProfile.id, {
          serviceCode,
          isEnabled: promoEnabled,
          description:
            'Quote-based brand post / reel campaign. Creator deliverables carry no guaranteed reach or ROI commitment.',
          pricingTiers: [
            {
              tierType: 'quote_starting_guide',
              amountMinor: Math.max(100, promoInr) * 100,
              currency: 'INR',
            },
          ],
        });
      }

      if (serviceCode === 'brand_endorsement') {
        const milestoneText =
          endorseMilestones.trim() || 'Milestone-escrowed long-term brand ambassadorship.';
        return upsertTalentOffering(primaryProfile.id, {
          serviceCode,
          isEnabled: endorseEnabled,
          description: milestoneText,
          configJson: { milestoneTemplate: milestoneText },
          pricingTiers: [
            {
              tierType: 'quote_starting_guide',
              amountMinor: Math.max(100, endorseInr) * 100,
              currency: 'INR',
            },
          ],
        });
      }

      return upsertTalentOffering(primaryProfile.id, {
        serviceCode: 'live_appearance_event',
        isEnabled: eventEnabled,
        description: `Private gala, keynote or red-carpet appearance (${eventDurationMins} mins • Primary TZ: ${eventTimezone}).`,
        configJson: {
          eventTimezone,
          guideDurationMinutes: eventDurationMins,
        },
        pricingTiers: [
          {
            tierType: 'quote_starting_guide',
            amountMinor: Math.max(100, eventInr) * 100,
            currency: 'INR',
          },
        ],
      });
    },
    onSuccess: (_res, serviceCode) => {
      setSavedBanner({
        type: 'success',
        text: `Updated ${serviceCode.replace(/_/g, ' ')} offering & INR pricing tiers.`,
      });
    },
    onError: (err: unknown) => {
      setSavedBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save offering.',
      });
    },
  });

  return (
    <CelebrityShell
      title="Service Offerings & Rate Card"
      subtitle="Configure fixed-rate Personal Video Shoutouts alongside quote-based Social, Brand Endorsement, and Live Appearance mandates."
    >
      {savedBanner && (
        <div
          className={`p-space-md rounded-xl border text-sm font-medium ${
            savedBanner.type === 'success'
              ? 'bg-primary-fixed/80 border-primary/30 text-on-primary-fixed'
              : 'bg-error-container border-error/30 text-on-error-container'
          }`}
        >
          {savedBanner.text}
        </div>
      )}

      {loadingProfiles ? (
        <GlassCard className="p-space-xl text-center font-body-sm text-on-surface-variant">
          Loading studio service catalog...
        </GlassCard>
      ) : !primaryProfile ? (
        <GlassCard className="p-space-xl text-center font-body-sm text-on-surface-variant">
          No talent profile found for offering configuration.
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-space-lg">
          {/* 1. Personal Video Shoutout */}
          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-label-caps text-[10px] uppercase tracking-wider font-bold text-secondary">
                  Fixed Pricing • Instant Checkout
                </span>
                <h2 className="font-display text-xl font-bold text-on-surface">
                  1. Personal Video Shoutout
                </h2>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={shoutoutEnabled}
                  onChange={(e) => setShoutoutEnabled(e.target.checked)}
                  className="accent-secondary w-4 h-4"
                />
                Enabled
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                  Personal Base Rate (INR)
                </label>
                <input
                  type="number"
                  min={500}
                  value={shoutoutInr}
                  onChange={(e) => setShoutoutInr(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                />
                <span className="text-[11px] text-secondary font-semibold">
                  {formatInr(shoutoutInr)}
                </span>
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                  Standard SLA (Hours)
                </label>
                <input
                  type="number"
                  min={12}
                  value={shoutoutDeliveryHours}
                  onChange={(e) => setShoutoutDeliveryHours(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                />
              </div>
            </div>

            <div className="p-3 rounded-lg bg-surface-container-low/60 border border-outline-variant/25 space-y-2">
              <label className="flex items-center justify-between text-xs font-bold">
                <span>Enable Express 24h Surcharge</span>
                <input
                  type="checkbox"
                  checked={expressEnabled}
                  onChange={(e) => setExpressEnabled(e.target.checked)}
                  className="accent-secondary w-4 h-4"
                />
              </label>
              {expressEnabled && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    value={expressInr}
                    onChange={(e) => setExpressInr(Number(e.target.value))}
                    placeholder="Express Fee INR"
                    className="px-3 py-1.5 rounded bg-white border border-outline-variant/40 text-xs"
                  />
                  <input
                    type="number"
                    value={expressHours}
                    onChange={(e) => setExpressHours(Number(e.target.value))}
                    placeholder="Express Hours"
                    className="px-3 py-1.5 rounded bg-white border border-outline-variant/40 text-xs"
                  />
                </div>
              )}
            </div>

            <div className="p-3 rounded-lg bg-surface-container-low/60 border border-outline-variant/25 space-y-2">
              <label className="flex items-center justify-between text-xs font-bold">
                <span>Commercial License Tier</span>
                <input
                  type="checkbox"
                  checked={commercialEnabled}
                  onChange={(e) => setCommercialEnabled(e.target.checked)}
                  className="accent-secondary w-4 h-4"
                />
              </label>
              {commercialEnabled && (
                <input
                  type="number"
                  value={commercialInr}
                  onChange={(e) => setCommercialInr(Number(e.target.value))}
                  placeholder="Commercial Rate INR"
                  className="w-full px-3 py-1.5 rounded bg-white border border-outline-variant/40 text-xs"
                />
              )}
            </div>

            <button
              type="button"
              onClick={() => saveOfferingMutation.mutate('personal_video_shoutout')}
              disabled={saveOfferingMutation.isPending}
              className="w-full py-2.5 rounded-full bg-secondary text-on-secondary text-xs font-bold"
            >
              Save Personal Video Shoutout
            </button>
          </GlassCard>

          {/* 2. Social Media Promotion */}
          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-label-caps text-[10px] uppercase tracking-wider font-bold text-secondary">
                  Quote-Based • Creator Mandate
                </span>
                <h2 className="font-display text-xl font-bold text-on-surface">
                  2. Social Media Promotion
                </h2>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={promoEnabled}
                  onChange={(e) => setPromoEnabled(e.target.checked)}
                  className="accent-secondary w-4 h-4"
                />
                Enabled
              </label>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                Starting Quote Guide (INR)
              </label>
              <input
                type="number"
                min={1000}
                value={promoInr}
                onChange={(e) => setPromoInr(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
              />
              <span className="text-[11px] text-secondary font-semibold">
                {formatInr(promoInr)} starting guide
              </span>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-secondary-container/30 border border-secondary/20 text-xs text-on-surface cursor-pointer">
              <input
                type="checkbox"
                checked={promoAck}
                onChange={(e) => setPromoAck(e.target.checked)}
                className="mt-0.5 accent-secondary"
              />
              <span>
                <strong>No-Guarantee Acknowledgment:</strong> Sponsored posts commit strictly to agreed creative publication, without guaranteed views, conversions, or algorithmic ROI.
              </span>
            </label>

            <button
              type="button"
              onClick={() => saveOfferingMutation.mutate('social_media_promotion')}
              disabled={saveOfferingMutation.isPending}
              className="w-full py-2.5 rounded-full bg-secondary text-on-secondary text-xs font-bold"
            >
              Save Social Media Promotion
            </button>
          </GlassCard>

          {/* 3. Brand Endorsement */}
          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-label-caps text-[10px] uppercase tracking-wider font-bold text-secondary">
                  Quote-Based • Multi-Milestone
                </span>
                <h2 className="font-display text-xl font-bold text-on-surface">
                  3. Brand Endorsement
                </h2>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={endorseEnabled}
                  onChange={(e) => setEndorseEnabled(e.target.checked)}
                  className="accent-secondary w-4 h-4"
                />
                Enabled
              </label>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                Starting Endorsement Retainer (INR)
              </label>
              <input
                type="number"
                min={5000}
                value={endorseInr}
                onChange={(e) => setEndorseInr(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
              />
              <span className="text-[11px] text-secondary font-semibold">
                {formatInr(endorseInr)} starting guide
              </span>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                Standard Escrow Milestones Template
              </label>
              <textarea
                rows={3}
                value={endorseMilestones}
                onChange={(e) => setEndorseMilestones(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs"
              />
            </div>

            <button
              type="button"
              onClick={() => saveOfferingMutation.mutate('brand_endorsement')}
              disabled={saveOfferingMutation.isPending}
              className="w-full py-2.5 rounded-full bg-secondary text-on-secondary text-xs font-bold"
            >
              Save Brand Endorsement
            </button>
          </GlassCard>

          {/* 4. Live Appearance & Event */}
          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-label-caps text-[10px] uppercase tracking-wider font-bold text-secondary">
                  Quote-Based • In-Person / Keynote
                </span>
                <h2 className="font-display text-xl font-bold text-on-surface">
                  4. Live Appearance & Event
                </h2>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={eventEnabled}
                  onChange={(e) => setEventEnabled(e.target.checked)}
                  className="accent-secondary w-4 h-4"
                />
                Enabled
              </label>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                Starting Appearance Guide (INR)
              </label>
              <input
                type="number"
                min={5000}
                value={eventInr}
                onChange={(e) => setEventInr(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
              />
              <span className="text-[11px] text-secondary font-semibold">
                {formatInr(eventInr)} starting guide
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                  Event Home Timezone
                </label>
                <select
                  value={eventTimezone}
                  onChange={(e) => setEventTimezone(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs"
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                  <option value="Europe/London">Europe/London (GMT/BST)</option>
                  <option value="America/New_York">America/New_York (EST)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                  Guide Duration (Mins)
                </label>
                <input
                  type="number"
                  min={15}
                  value={eventDurationMins}
                  onChange={(e) => setEventDurationMins(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => saveOfferingMutation.mutate('live_appearance_event')}
              disabled={saveOfferingMutation.isPending}
              className="w-full py-2.5 rounded-full bg-secondary text-on-secondary text-xs font-bold"
            >
              Save Live Appearance & Event
            </button>
          </GlassCard>
        </div>
      )}
    </CelebrityShell>
  );
}
