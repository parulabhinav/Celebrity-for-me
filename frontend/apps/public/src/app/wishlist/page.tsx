'use client';

import React from 'react';
import Link from 'next/link';
import { ProtectedRoute } from '@cfm/api/ProtectedRoute';
import { GlassCard } from '@cfm/ui/GlassCard';
import { useWishlist } from '@cfm/api/wishlist';

function WishlistContent() {
  const { items, remove } = useWishlist();

  return (
    <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-xl space-y-space-lg">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-space-sm">
        <div>
          <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
            Curated Shortlist
          </span>
          <h1 className="font-headline-lg text-headline-lg text-primary font-bold">
            Saved Wishlist
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Your saved celebrity profiles for upcoming family milestones and brand campaigns.
          </p>
        </div>

        <Link
          href="/discover"
          className="px-6 py-3 rounded-full bg-primary text-on-primary hover:bg-primary-container font-label-md text-label-md font-bold shadow-md transition-all self-start md:self-auto"
        >
          Discover More Stars
        </Link>
      </div>

      {items.length === 0 ? (
        <GlassCard surface="1" className="p-space-2xl rounded-[1rem] text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-secondary-fixed/50 text-secondary flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-3xl">favorite_border</span>
          </div>
          <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
            No saved talents yet. Start discovering.
          </h2>
          <p className="font-body-md text-body-md text-on-surface-variant max-w-md mx-auto">
            Tap the heart icon on any verified celebrity profile to save them to your personal
            wishlist.
          </p>
          <Link
            href="/discover"
            className="inline-flex items-center gap-2 px-7 py-3 rounded-full bg-primary text-on-primary font-label-lg text-label-lg font-bold shadow-md"
          >
            <span>Discover Stars</span>
            <span className="material-symbols-outlined text-base">arrow_forward</span>
          </Link>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-space-lg">
          {items.map((item) => (
            <GlassCard
              key={item.slug}
              surface="1"
              specularRim
              className="rounded-[1rem] p-space-lg flex flex-col justify-between gap-space-md shadow-lg"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-caps text-label-caps font-bold uppercase">
                    {item.categoryLabel}
                  </span>
                  {item.rateInrFormatted && (
                    <span className="font-label-md text-label-md text-primary font-bold">
                      {item.rateInrFormatted}
                    </span>
                  )}
                </div>
                <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
                  {item.displayName}
                </h2>
                <p className="font-body-sm text-body-sm text-on-surface-variant line-clamp-2">
                  {item.headline}
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <Link
                  href={`/talent/${encodeURIComponent(item.slug)}`}
                  className="flex-1 py-2.5 px-4 rounded-full bg-primary hover:bg-primary-container text-on-primary text-center font-label-md text-label-md font-bold transition-colors"
                >
                  View &amp; Book
                </Link>
                <button
                  type="button"
                  onClick={() => remove(item.slug)}
                  className="py-2.5 px-4 rounded-full bg-error-container/70 hover:bg-error hover:text-white text-on-error-container font-label-md text-label-md font-bold transition-colors"
                >
                  Remove
                </button>
              </div>
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}

export default function WishlistPage() {
  return (
    <ProtectedRoute>
      <WishlistContent />
    </ProtectedRoute>
  );
}
