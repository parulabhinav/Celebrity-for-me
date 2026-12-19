'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ManagerShell } from '@/components/ManagerShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { useAuth } from '@cfm/api/AuthContext';
import { listAccessibleTalentProfiles } from '@cfm/api/portal';

export default function ManagerAssignedCelebritiesPage() {
  const { isAuthenticated } = useAuth();

  const { data: profiles = [], isLoading } = useQuery({
    queryKey: ['portal-profiles'],
    queryFn: listAccessibleTalentProfiles,
    enabled: isAuthenticated,
    retry: false,
  });

  return (
    <ManagerShell
      title="Assigned Celebrities"
      subtitle="Talent profiles delegated to you by the celebrity account owner."
    >
      {isLoading ? (
        <GlassCard className="p-space-xl text-center text-sm text-on-surface-variant">
          Loading assigned celebrity profiles...
        </GlassCard>
      ) : profiles.length === 0 ? (
        <GlassCard className="p-space-xl text-center space-y-2">
          <p className="font-display text-lg font-bold text-on-surface">
            No Assigned Celebrities Found
          </p>
          <p className="text-xs text-on-surface-variant">
            Ask the celebrity account owner to authorize your manager email from their Managers panel.
          </p>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-space-lg">
          {profiles.map((profile) => (
            <GlassCard key={profile.id} className="p-space-lg border border-outline-variant/25 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="font-label-caps text-[10px] uppercase tracking-wider font-bold text-secondary">
                    @{profile.slug} • {profile.accessRole}
                  </span>
                  <h2 className="font-display text-2xl font-bold text-primary">
                    {profile.displayName}
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    {profile.headline || 'Verified CelebrityForMe Profile'}
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed text-[10px] font-bold uppercase">
                  {profile.verificationStatus}
                </span>
              </div>

              <p className="font-body-sm text-xs text-on-surface-variant line-clamp-3">
                {profile.bio || 'No biography set yet.'}
              </p>

              <div className="pt-2 flex flex-wrap gap-2">
                <Link
                  href="/bookings"
                  className="px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold"
                >
                  Bookings Queue
                </Link>
                <Link
                  href="/availability"
                  className="px-4 py-2 rounded-full bg-surface-container-high text-on-surface text-xs font-bold"
                >
                  Manage Availability
                </Link>
                <Link
                  href="/profile"
                  className="px-4 py-2 rounded-full bg-surface-container-low border border-outline-variant/30 text-on-surface text-xs font-bold"
                >
                  Edit Permitted Bio
                </Link>
              </div>
            </GlassCard>
          ))}
        </div>
      )}
    </ManagerShell>
  );
}
