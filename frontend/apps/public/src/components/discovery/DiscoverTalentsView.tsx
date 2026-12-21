'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { GlassCard } from '@cfm/ui/GlassCard';
import { InitialsAvatar, InitialsCover } from '@cfm/ui/InitialsAvatar';
import { listDiscoveryTalents, type DiscoveryTalentSummary } from '@cfm/api/bookings';
import { ApiClientError } from '@cfm/api/apiClient';
import { useWishlist } from '@cfm/api/wishlist';

const PORTRAIT_FALLBACK_GRADIENTS = [
  'from-primary via-primary-container to-secondary/80',
  'from-tertiary via-tertiary-container to-secondary/75',
  'from-primary-container via-surface-tint to-secondary-container/80',
  'from-secondary via-tertiary to-primary-container',
];

function TalentDiscoveryCard({
  talent,
  index,
}: {
  talent: DiscoveryTalentSummary;
  index: number;
}) {
  const { isSaved, toggle } = useWishlist();
  const saved = isSaved(talent.slug);

  return (
    <Link
      href={`/talent/${encodeURIComponent(talent.slug)}`}
      className="group block h-full"
    >
      <GlassCard
        surface="1"
        specularRim
        className="h-full rounded-[1rem] bg-surface-container-lowest/80 shadow-lg hover:shadow-2xl transition-all duration-300 flex flex-col"
      >
        <div className="relative h-64 w-full overflow-hidden">
          <InitialsCover
            name={talent.displayName}
            imageUrl={talent.coverImageUrl ?? talent.profileImageUrl}
            index={index}
            className="h-64 w-full"
            imgClassName="group-hover:scale-105 transition-transform duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-on-surface/85 via-on-surface/20 to-transparent pointer-events-none" />

          <div className="absolute top-3 left-3 flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-lowest/90 backdrop-blur-md shadow-sm">
            <span className="material-symbols-outlined material-symbols-filled text-secondary text-sm">
              stars
            </span>
            <span className="font-label-caps text-label-caps font-bold text-primary uppercase">
              Verified Celebrity
            </span>
          </div>

          <div className="absolute top-3 right-3 flex items-center gap-1.5">
            <button
              type="button"
              aria-label={saved ? `Remove ${talent.displayName} from wishlist` : `Save ${talent.displayName} to wishlist`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggle({
                  slug: talent.slug,
                  displayName: talent.displayName,
                  headline: talent.headline || 'Verified CelebrityForMe Artist',
                  categoryLabel: 'Verified Roster',
                });
              }}
              className={`w-7 h-7 rounded-full flex items-center justify-center backdrop-blur-md transition-colors ${
                saved
                  ? 'bg-error-container text-error'
                  : 'bg-surface-container-lowest/85 text-on-surface-variant hover:text-error'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[15px] ${
                  saved ? 'material-symbols-filled' : ''
                }`}
              >
                favorite
              </span>
            </button>
            <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary/85 text-white backdrop-blur-md">
              <span className="material-symbols-outlined text-[13px] text-secondary-fixed">
                verified
              </span>
              <span className="font-label-caps text-label-caps font-semibold uppercase">
                {talent.verificationStatus}
              </span>
            </div>
          </div>

          <div className="absolute bottom-3 left-3 right-3 text-white flex items-center gap-2.5">
            <InitialsAvatar
              name={talent.displayName}
              imageUrl={talent.profileImageUrl}
              size="sm"
              className="shrink-0"
            />
            <div className="min-w-0">
              <h3 className="font-headline-sm text-headline-sm font-bold tracking-tight truncate">
                {talent.displayName}
              </h3>
              <p className="font-body-sm text-body-sm text-white/85 line-clamp-1">
                {talent.headline || 'Verified CelebrityForMe Artist'}
              </p>
            </div>
          </div>
        </div>

        <div className="p-space-md flex flex-col flex-grow justify-between space-y-space-md">
          <div className="space-y-2.5">
            <p className="font-body-sm text-body-sm text-on-surface-variant line-clamp-2 min-h-[2.5rem]">
              {talent.bio ||
                'Available for bespoke 1-on-1 personal video shoutouts and verified concierge mandates.'}
            </p>
            <div className="p-3 rounded-[0.75rem] bg-surface-container-low flex items-center justify-between">
              <div>
                <span className="font-label-caps text-label-caps uppercase text-secondary font-bold block">
                  Slug Reference
                </span>
                <span className="font-label-md text-label-md font-bold text-primary">
                  /{talent.slug}
                </span>
              </div>
              <span className="font-label-caps text-label-caps px-2 py-1 rounded-sm bg-secondary-fixed text-on-secondary-fixed font-bold">
                LIVE ROSTER
              </span>
            </div>
          </div>

          <div className="w-full py-3 rounded-full bg-primary text-on-primary font-label-lg text-label-lg font-bold flex items-center justify-center gap-2 group-hover:bg-primary-container shadow-md transition-all">
            <span>Book Request</span>
            <span className="material-symbols-outlined text-base">arrow_forward</span>
          </div>
        </div>
      </GlassCard>
    </Link>
  );
}

const CATEGORY_FILTERS = [
  { slug: 'all', label: 'All Roster' },
  { slug: 'tollywood', label: 'Tollywood' },
  { slug: 'music', label: 'Music' },
  { slug: 'sports', label: 'Sports' },
  { slug: 'creators', label: 'Creators' },
] as const;

function PortalRedirectToast() {
  const searchParams = useSearchParams();
  if (searchParams.get('notice') !== 'celebrity_only') return null;

  return (
    <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop pt-space-md">
      <div className="p-3.5 rounded-xl bg-secondary-fixed/85 border border-secondary/35 text-on-secondary-fixed text-sm font-medium flex items-center gap-2.5 shadow-sm">
        <span className="material-symbols-outlined text-secondary">lock</span>
        <span>This area is for celebrities only. Browse verified talent below or sign in with a Celebrity Portal account.</span>
      </div>
    </div>
  );
}

export function DiscoverTalentsView({ compactHero = false }: { compactHero?: boolean }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['discovery-talents', submittedQuery, selectedCategory],
    queryFn: () =>
      listDiscoveryTalents({
        q: submittedQuery || undefined,
        category: selectedCategory,
        limit: 20,
      }),
  });

  const talents = data?.data ?? [];
  const totalItems = data?.meta?.pagination?.totalItems ?? talents.length;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittedQuery(searchTerm.trim());
  };

  return (
    <div className="w-full">
      <Suspense fallback={null}>
        <PortalRedirectToast />
      </Suspense>
      {/* Hero Section */}
      <section className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop pt-space-xl pb-space-lg">
        <div className="flex flex-col items-center text-center max-w-4xl mx-auto space-y-space-md">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-surface-container-lowest/80 backdrop-blur-md shadow-sm">
            <span className="material-symbols-outlined material-symbols-filled text-secondary text-sm">
              hotel_class
            </span>
            <span className="font-label-caps text-label-caps text-secondary font-bold tracking-widest uppercase">
              Verified Sovereign Celebrity Network
            </span>
            <span className="w-1.5 h-1.5 rounded-full bg-secondary-container" />
            <span className="font-label-md text-label-md text-on-surface-variant font-medium">
              Live Directory
            </span>
          </div>

          <h1
            className={`font-display-hero ${
              compactHero ? 'text-headline-lg md:text-display-hero' : 'text-display-hero-mobile md:text-display-hero'
            } text-on-surface tracking-tight leading-[1.08] max-w-3xl`}
          >
            Connect Directly with Iconic{' '}
            <span className="text-primary font-bold">Verified Superstars</span>
          </h1>

          <p className="font-body-lg text-body-lg text-on-surface-variant max-w-2xl leading-relaxed">
            Browse verified talents live from the CelebrityForMe directory, submit personalized
            shoutout mandates with idempotent escrow protection, and track every state transition.
          </p>

          <div className="pt-space-xs flex flex-wrap items-center justify-center gap-space-sm">
            <Link
              href="/talent/dev-verified-star"
              className="px-6 py-3 rounded-full bg-primary text-on-primary hover:bg-primary-container font-label-md text-label-md font-bold shadow-md transition-all flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-base text-secondary-fixed">
                verified
              </span>
              <span>Book Live Talent (dev-verified-star)</span>
            </Link>
            <Link
              href="/talent/mahesh-babu"
              className="px-6 py-3 rounded-full bg-surface-container-lowest/75 border border-rose-gold/40 text-on-surface hover:bg-surface-container-lowest font-label-md text-label-md font-semibold transition-all flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-base text-secondary">stars</span>
              <span>Mahesh Babu Showcase (404 Fallback)</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Search Console */}
      <section className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop pb-space-xl">
        <GlassCard
          surface="1"
          className="p-space-md md:p-space-lg rounded-[1rem] bg-surface-container-lowest/75 shadow-xl"
        >
          <form
            onSubmit={handleSearch}
            className="flex flex-col md:flex-row items-stretch md:items-end gap-space-md"
          >
            <div className="flex-1 flex flex-col gap-1.5">
              <label
                htmlFor="discover-search"
                className="font-label-caps text-label-caps uppercase tracking-wider text-secondary font-bold flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-sm">search</span>
                Search Verified Talents
              </label>
              <input
                id="discover-search"
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by display name or headline (e.g. Dev Verified Star)..."
                className="w-full bg-surface-container-low/80 text-on-surface font-body-md text-body-md rounded-[0.75rem] px-4 py-3 placeholder:text-outline focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-gold-amber/40 transition-all"
              />
            </div>

            <div className="flex items-center gap-space-sm">
              <button
                type="submit"
                className="px-6 py-3 rounded-full bg-primary text-on-primary font-label-lg text-label-lg font-bold flex items-center justify-center gap-2 shadow-md hover:bg-primary-container transition-all"
              >
                <span>Search Roster</span>
                <span className="material-symbols-outlined text-base">arrow_forward</span>
              </button>
              {submittedQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setSubmittedQuery('');
                  }}
                  className="px-4 py-3 rounded-full bg-surface-container text-on-surface-variant font-label-md text-label-md font-semibold hover:bg-surface-container-high transition-colors"
                >
                  Reset
                </button>
              )}
            </div>
          </form>

          <div className="mt-4 pt-3 border-t border-outline-variant/20 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {CATEGORY_FILTERS.map((cat) => (
                <button
                  key={cat.slug}
                  type="button"
                  onClick={() => setSelectedCategory(cat.slug)}
                  className={`px-3 py-1 rounded-full font-label-md text-label-md transition-colors ${
                    selectedCategory === cat.slug
                      ? 'bg-primary text-on-primary font-bold shadow-sm'
                      : 'bg-surface-container text-on-surface hover:bg-secondary-fixed/50'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-4">
              <span className="font-body-sm text-body-sm text-on-surface-variant flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary-container" />
                Live Roster: <strong className="text-primary">{totalItems}</strong> verified
              </span>
              <Link
                href="/my-bookings"
                className="font-label-md text-label-md text-primary font-semibold underline decoration-gold-amber underline-offset-4"
              >
                My Bookings →
              </Link>
            </div>
          </div>
        </GlassCard>
      </section>

      {/* Roster Grid */}
      <section className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop pb-space-2xl">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-space-lg gap-space-sm">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="material-symbols-outlined text-secondary text-base">grade</span>
              <span className="font-label-caps text-label-caps uppercase text-secondary font-bold tracking-widest">
                Live Discovery Feed
              </span>
            </div>
            <h2 className="font-headline-lg text-headline-lg text-on-surface font-semibold tracking-tight">
              Verified Talents On-Roster
            </h2>
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-space-md lg:gap-space-lg">
            {[0, 1, 2, 3].map((slot) => (
              <GlassCard
                key={slot}
                surface="1"
                className="h-96 rounded-[1rem] p-space-md animate-pulse bg-surface-container-lowest/60"
              />
            ))}
          </div>
        ) : isError ? (
          <GlassCard surface="2" className="p-space-xl rounded-[1rem] text-center space-y-3">
            <span className="material-symbols-outlined text-4xl text-error">cloud_off</span>
            <h3 className="font-headline-sm text-headline-sm text-primary font-bold">
              Unable to Load Live Talent Directory
            </h3>
            <p className="font-body-md text-body-md text-on-surface-variant max-w-lg mx-auto">
              {error instanceof ApiClientError
                ? error.message
                : 'Make sure the backend is running on http://localhost:3000 with ALLOWED_ORIGINS=http://localhost:3001.'}
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="px-6 py-2.5 rounded-full bg-primary text-on-primary font-label-md text-label-md font-bold"
            >
              Retry Connection
            </button>
          </GlassCard>
        ) : talents.length === 0 ? (
          <GlassCard surface="1" className="p-space-xl rounded-[1rem] text-center space-y-3">
            <span className="material-symbols-outlined text-4xl text-secondary">search_off</span>
            <h3 className="font-headline-sm text-headline-sm text-primary font-bold">
              No Matching Talents Found
            </h3>
            <p className="font-body-md text-body-md text-on-surface-variant">
              Try clearing your search filter or inspect the Mahesh Babu showcase profile.
            </p>
          </GlassCard>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-space-md lg:gap-space-lg">
            {talents.map((talent, idx) => (
              <TalentDiscoveryCard key={talent.id} talent={talent} index={idx} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
