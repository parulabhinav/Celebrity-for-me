'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { GlassCard } from '@cfm/ui/GlassCard';
import { listDiscoveryTalents } from '@cfm/api/bookings';
import { MAHESH_BABU_MOCK } from '@cfm/api/mockTalents';

const ABOUT_PILLARS = [
  {
    icon: 'verified_user',
    kicker: 'Direct Agency Mandates',
    title: '100% Verified Celebrity Roster',
    description:
      'Every superstar profile is KYC-cleared directly with official talent management desks—zero brokers, zero unverified middlemen.',
  },
  {
    icon: 'lock_clock',
    kicker: 'Sovereign Escrow Protection',
    title: '24-Hour Acceptance SLA',
    description:
      'Your honorarium stays locked in encrypted INR escrow. If management cannot confirm within 24 hours, 100% of your funds auto-refund.',
  },
  {
    icon: 'payments',
    kicker: 'Transparent INR Pricing',
    title: 'Fixed Rates & Institutional Quotes',
    description:
      'Upfront fixed honorariums for 10-minute personal interactions and structured quote negotiations for brand endorsements and galas.',
  },
] as const;

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    icon: 'travel_explore',
    title: 'Discover Star',
    description:
      'Browse verified icons across Tollywood, Music, Sports, and Creators with real availability.',
  },
  {
    step: '02',
    icon: 'edit_note',
    title: 'Choose Interaction',
    description:
      'Pick a celebration wish, mentorship call, or dialogue dedication with your personalized prompt.',
  },
  {
    step: '03',
    icon: 'shield_locked',
    title: 'Secure Escrow',
    description:
      'Place an idempotent INR escrow hold. Funds release only after successful session fulfillment.',
  },
  {
    step: '04',
    icon: 'video_camera_front',
    title: 'Live Session',
    description:
      'Your private chat & Google Meet relay unlocks 2 hours before your scheduled time slot.',
  },
] as const;

const CARD_GRADIENTS = [
  'from-primary via-primary-container to-secondary/80',
  'from-tertiary via-tertiary-container to-secondary/75',
  'from-primary-container via-surface-tint to-secondary-container/80',
  'from-secondary via-tertiary to-primary-container',
];

export function LandingPageView() {
  const { data: discoveryData, isLoading } = useQuery({
    queryKey: ['landing-featured-talents'],
    queryFn: () => listDiscoveryTalents({ limit: 6 }),
  });

  const featuredTalents = discoveryData?.data ?? [];

  return (
    <div className="w-full overflow-hidden">
      {/* 1. HERO SECTION */}
      <section className="relative max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop pt-space-xl pb-space-2xl">
        <div
          aria-hidden="true"
          className="absolute -top-24 left-1/2 -translate-x-1/2 w-[820px] h-[360px] bg-secondary-fixed/35 blur-[120px] rounded-full pointer-events-none -z-10"
        />
        <div
          aria-hidden="true"
          className="absolute top-32 right-[-5%] w-[420px] h-[360px] bg-primary-fixed/30 blur-[120px] rounded-full pointer-events-none -z-10"
        />

        <GlassCard
          surface="1"
          specularRim
          className="rounded-[1.5rem] p-space-lg md:p-space-2xl text-center shadow-2xl"
        >
          <div className="max-w-4xl mx-auto space-y-space-lg">
            {/* Floating Trust Row */}
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-surface-container-lowest/90 shadow-sm font-label-caps text-label-caps text-primary font-bold uppercase">
                <span className="material-symbols-outlined material-symbols-filled text-secondary text-[15px]">
                  verified
                </span>
                Verified Talents
              </span>
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-surface-container-lowest/90 shadow-sm font-label-caps text-label-caps text-secondary font-bold uppercase">
                <span className="material-symbols-outlined text-primary text-[15px]">
                  lock_clock
                </span>
                Escrow Protected (₹ INR)
              </span>
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-surface-container-lowest/90 shadow-sm font-label-caps text-label-caps text-on-surface-variant font-bold uppercase">
                <span className="material-symbols-outlined text-secondary text-[15px]">
                  schedule
                </span>
                Strict 24h SLA
              </span>
            </div>

            <h1 className="font-display-hero text-display-hero-mobile md:text-display-hero text-on-surface tracking-tight leading-[1.08]">
              Book India&apos;s Top Celebrities for{' '}
              <span className="text-primary font-bold">Personal Moments</span>
            </h1>

            <p className="font-body-lg text-body-lg text-on-surface-variant max-w-2xl mx-auto leading-relaxed">
              From milestone family birthday wishes and 1-on-1 mentorship calls to flagship brand
              campaigns—connect directly with verified Indian icons under sovereign escrow
              protection.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-space-md pt-space-xs">
              <Link
                href="/discover"
                className="px-8 py-4 rounded-full bg-gradient-to-r from-primary-container via-primary to-primary-container text-white font-label-lg text-label-lg font-bold shadow-[0_8px_24px_-4px_rgba(15,82,68,0.4)] hover:scale-[1.01] transition-all flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-secondary-fixed">stars</span>
                <span>Discover Stars</span>
                <span className="material-symbols-outlined text-lg">arrow_forward</span>
              </Link>

              <a
                href="#how-it-works"
                className="px-8 py-4 rounded-full bg-surface-container-lowest/75 backdrop-blur-md border border-rose-gold/40 text-on-surface font-label-lg text-label-lg font-semibold hover:bg-surface-container-lowest transition-all flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-secondary">play_circle</span>
                <span>How It Works</span>
              </a>
            </div>
          </div>
        </GlassCard>
      </section>

      {/* 2. ABOUT US SECTION */}
      <section className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop pb-space-2xl">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-space-lg gap-space-sm">
          <div>
            <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
              About CelebrityForMe
            </span>
            <h2 className="font-headline-lg text-headline-lg-mobile md:text-headline-lg text-primary font-semibold">
              Haute Concierge Access, Built on Trust
            </h2>
          </div>
          <p className="font-body-md text-body-md text-on-surface-variant max-w-md">
            Designed for discerning families, founders, and enterprise brands seeking authenticated
            access to India&apos;s foremost icons.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-space-lg">
          {ABOUT_PILLARS.map((pillar) => (
            <GlassCard
              key={pillar.title}
              surface="1"
              specularRim
              className="rounded-[1rem] p-space-lg space-y-space-sm shadow-lg"
            >
              <div className="w-12 h-12 rounded-full bg-secondary-fixed/50 flex items-center justify-center text-secondary">
                <span className="material-symbols-outlined text-2xl">{pillar.icon}</span>
              </div>
              <span className="font-label-caps text-label-caps uppercase tracking-wider text-secondary font-bold block">
                {pillar.kicker}
              </span>
              <h3 className="font-headline-sm text-headline-sm text-primary font-bold">
                {pillar.title}
              </h3>
              <p className="font-body-md text-body-md text-on-surface-variant leading-relaxed">
                {pillar.description}
              </p>
            </GlassCard>
          ))}
        </div>
      </section>

      {/* 3. HOW IT WORKS SECTION */}
      <section
        id="how-it-works"
        className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop pb-space-2xl scroll-mt-24"
      >
        <div className="text-center max-w-2xl mx-auto mb-space-lg space-y-2">
          <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
            4-Step Concierge Protocol
          </span>
          <h2 className="font-headline-lg text-headline-lg-mobile md:text-headline-lg text-primary font-semibold">
            How It Works
          </h2>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Every booking follows an immutable escrow-backed lifecycle from discovery to live
            consultation.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
          {HOW_IT_WORKS_STEPS.map((item) => (
            <GlassCard
              key={item.step}
              surface="2"
              className="rounded-[1rem] p-space-lg space-y-3 shadow-lg"
            >
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-full bg-primary text-on-primary flex items-center justify-center shadow-md">
                  <span className="material-symbols-outlined text-xl text-secondary-fixed">
                    {item.icon}
                  </span>
                </div>
                <span className="font-headline-md text-headline-md font-bold text-secondary/40">
                  {item.step}
                </span>
              </div>
              <h3 className="font-headline-sm text-headline-sm text-primary font-bold">
                {item.title}
              </h3>
              <p className="font-body-sm text-body-sm text-on-surface-variant leading-relaxed">
                {item.description}
              </p>
            </GlassCard>
          ))}
        </div>
      </section>

      {/* 4. FEATURED TALENTS PREVIEW */}
      <section className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop pb-space-2xl">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-space-lg gap-space-sm">
          <div>
            <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
              Curated Roster Preview
            </span>
            <h2 className="font-headline-lg text-headline-lg-mobile md:text-headline-lg text-primary font-semibold">
              Featured Verified Talents
            </h2>
          </div>
          <Link
            href="/discover"
            className="inline-flex items-center gap-1.5 font-label-lg text-label-lg text-primary font-bold underline decoration-gold-amber underline-offset-4"
          >
            <span>Explore Full Directory</span>
            <span className="material-symbols-outlined text-lg">arrow_forward</span>
          </Link>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-space-lg">
            {[0, 1, 2].map((idx) => (
              <GlassCard
                key={idx}
                surface="1"
                className="h-72 rounded-[1rem] animate-pulse bg-surface-container-lowest/60"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-space-lg">
            {featuredTalents.slice(0, 6).map((talent, idx) => {
              const initials = talent.displayName
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((p) => p[0]?.toUpperCase() ?? '')
                .join('');
              const isMahesh = talent.slug === 'mahesh-babu';

              return (
                <Link
                  key={talent.id}
                  href={`/talent/${encodeURIComponent(talent.slug)}`}
                  className="group block"
                >
                  <GlassCard
                    surface="1"
                    specularRim
                    className="rounded-[1rem] bg-surface-container-lowest/85 shadow-lg group-hover:shadow-2xl transition-all h-full flex flex-col"
                  >
                    <div
                      className={`relative h-52 w-full overflow-hidden bg-gradient-to-br ${
                        CARD_GRADIENTS[idx % CARD_GRADIENTS.length]
                      } flex items-center justify-center`}
                    >
                      {isMahesh ? (
                        <img
                          src={MAHESH_BABU_MOCK.portraitUrl}
                          alt={talent.displayName}
                          className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
                        />
                      ) : (
                        <span className="font-display-hero text-5xl font-bold text-white/90 group-hover:scale-105 transition-transform duration-500">
                          {initials}
                        </span>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-on-surface/85 via-on-surface/20 to-transparent" />
                      <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-surface-container-lowest/90 text-primary font-label-caps text-label-caps font-bold flex items-center gap-1">
                        <span className="material-symbols-outlined text-[13px]">verified</span>
                        VERIFIED
                      </div>
                      <div className="absolute bottom-3 left-3 right-3 text-white">
                        <h3 className="font-headline-sm text-headline-sm font-bold">
                          {talent.displayName}
                        </h3>
                        <p className="font-body-sm text-body-sm text-white/85 line-clamp-1">
                          {talent.headline || 'Verified CelebrityForMe Icon'}
                        </p>
                      </div>
                    </div>

                    <div className="p-space-md flex items-center justify-between gap-2 mt-auto">
                      <span className="font-body-sm text-body-sm text-on-surface-variant line-clamp-1">
                        {talent.bio || 'Available for personal 1-on-1 interactions.'}
                      </span>
                      <span className="shrink-0 px-3.5 py-1.5 rounded-full bg-primary text-on-primary font-label-caps text-label-caps font-bold">
                        View
                      </span>
                    </div>
                  </GlassCard>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. FINAL CTA BANNER */}
      <section className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop pb-space-2xl">
        <GlassCard
          surface="2"
          specularRim
          className="rounded-[1.5rem] p-space-xl md:p-space-2xl text-center shadow-2xl space-y-space-md"
        >
          <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
            Imperial Club Enrollment
          </span>
          <h2 className="font-headline-lg text-headline-lg-mobile md:text-headline-lg text-primary font-bold">
            Ready to Book?
          </h2>
          <p className="font-body-lg text-body-lg text-on-surface-variant max-w-xl mx-auto">
            Sign in to your patron account or register for private beta access to reserve an
            upcoming 10-minute celebrity interaction.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-space-md pt-space-xs">
            <Link
              href="/login"
              className="px-8 py-3.5 rounded-full bg-primary hover:bg-primary-container text-on-primary font-label-lg text-label-lg font-bold shadow-lg transition-all"
            >
              Patron Sign In
            </Link>
            <Link
              href="/register"
              className="px-8 py-3.5 rounded-full bg-secondary-fixed hover:bg-secondary-container text-on-secondary-fixed font-label-lg text-label-lg font-bold shadow-sm transition-all"
            >
              Register / Join Waitlist
            </Link>
            <Link
              href="/register/celebrity"
              className="px-6 py-3.5 rounded-full bg-surface-container text-primary font-label-md text-label-md font-semibold hover:bg-surface-container-high transition-colors"
            >
              Are You a Celebrity?
            </Link>
          </div>
        </GlassCard>
      </section>
    </div>
  );
}
