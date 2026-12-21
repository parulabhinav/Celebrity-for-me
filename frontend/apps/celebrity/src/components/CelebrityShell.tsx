'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ProtectedRoute } from '@cfm/api/ProtectedRoute';
import { useAuth } from '@cfm/api/AuthContext';
import { getOwnTalentAccount, listAccessibleTalentProfiles } from '@cfm/api/portal';
import { GlassCard } from '@cfm/ui/GlassCard';
import { RoleTopbar } from '@cfm/ui/RoleTopbar';
import { MinimalPortalFooter } from '@cfm/ui/ShellPrimitives';

const CELEBRITY_NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { href: '/profile', label: 'Profile', icon: 'badge' },
  { href: '/portfolio', label: 'Events & Portfolio', icon: 'photo_library' },
  { href: '/services', label: 'Services', icon: 'design_services' },
  { href: '/availability', label: 'Availability', icon: 'calendar_month' },
  { href: '/bookings', label: 'Bookings', icon: 'inbox' },
  { href: '/sessions', label: 'Live Sessions', icon: 'video_camera_front' },
  { href: '/earnings', label: 'Earnings', icon: 'payments' },
  { href: '/settings', label: 'Bank & Settings', icon: 'account_balance' },
  { href: '/managers', label: 'Managers', icon: 'group_add' },
] as const;

export function CelebrityShell({
  title,
  subtitle,
  ownerOnly = false,
  children,
}: {
  title: string;
  subtitle: string;
  ownerOnly?: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { user, isAuthenticated, logout } = useAuth();
  const isOwner = Boolean(user?.roles.includes('talent'));

  const { data: profiles } = useQuery({
    queryKey: ['portal-profiles'],
    queryFn: listAccessibleTalentProfiles,
    enabled: isAuthenticated && isOwner,
    retry: false,
  });

  const { data: account } = useQuery({
    queryKey: ['portal-account'],
    queryFn: getOwnTalentAccount,
    enabled: isAuthenticated && isOwner,
    retry: false,
  });

  const verificationStatus =
    account?.verificationStatus ?? profiles?.[0]?.verificationStatus ?? 'unverified';

  const showPendingKycBanner =
    (profiles !== undefined || account !== undefined) &&
    verificationStatus !== 'verified';

  return (
    <ProtectedRoute
      requiredRoles={['talent']}
      ownerOnly={ownerOnly}
      redirectTo="/login"
      fallbackHomeHref="/dashboard"
    >
      <RoleTopbar
        brandLabel="CelebrityForMe Portal"
        brandSub="Talent Concierge Studio"
        brandHref="/dashboard"
        navItems={CELEBRITY_NAV_ITEMS}
        accountHref="/profile"
        accountLabel="My Account"
        userEmail={user?.email}
        userName={user?.name}
        roleBadge="Celebrity Owner"
        onLogout={async () => {
          await logout();
          router.push('/login');
        }}
      />

      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-xl space-y-space-lg min-h-[calc(100vh-140px)]">
        <GlassCard
          surface="1"
          specularRim
          className="rounded-[1rem] bg-surface-container-lowest/85 p-space-md md:p-space-lg shadow-xl"
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-primary text-on-primary font-label-caps text-label-caps font-bold uppercase">
                <span className="material-symbols-outlined text-[13px] text-secondary-fixed">
                  stars
                </span>
                Celebrity Portal
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full font-label-caps text-label-caps font-bold uppercase ${
                  verificationStatus === 'verified'
                    ? 'bg-primary-fixed text-on-primary-fixed-variant'
                    : 'bg-error-container text-on-error-container'
                }`}
              >
                KYC: {verificationStatus.replace(/_/g, ' ')}
              </span>
            </div>
            <h1 className="font-headline-lg text-headline-lg-mobile md:text-headline-lg text-primary font-semibold tracking-tight">
              {title}
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant">{subtitle}</p>
          </div>
        </GlassCard>

        {showPendingKycBanner && (
          <div className="p-space-md rounded-[1rem] bg-secondary-fixed/80 border border-secondary-container text-on-secondary-fixed flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
            <div className="flex items-start gap-2.5">
              <span className="material-symbols-outlined text-secondary text-xl mt-0.5">
                pending_actions
              </span>
              <div>
                <p className="font-label-md text-label-md font-bold">
                  Your KYC is pending review. You cannot accept bookings until admin approves.
                </p>
                <p className="font-body-sm text-xs opacity-90">
                  Accept Booking controls remain disabled until an administrator verifies your
                  agency mandate.
                </p>
              </div>
            </div>
            <Link
              href="/profile"
              className="px-4 py-2 rounded-full bg-primary text-on-primary font-label-caps text-label-caps font-bold uppercase shrink-0"
            >
              View Profile
            </Link>
          </div>
        )}

        {children}
      </div>

      <MinimalPortalFooter label="celebrity.celebrityforme.com • Talent Account Owner Portal" />
    </ProtectedRoute>
  );
}
