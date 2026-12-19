'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ProtectedRoute } from '@cfm/api/ProtectedRoute';
import { useAuth } from '@cfm/api/AuthContext';
import { listAccessibleTalentProfiles } from '@cfm/api/portal';
import { GlassCard } from '@cfm/ui/GlassCard';
import { RoleTopbar } from '@cfm/ui/RoleTopbar';
import { MinimalPortalFooter } from '@cfm/ui/ShellPrimitives';

const MANAGER_NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { href: '/celebrities', label: 'Assigned Celebrities', icon: 'stars' },
  { href: '/bookings', label: 'Bookings', icon: 'inbox' },
  { href: '/availability', label: 'Availability', icon: 'calendar_month' },
  { href: '/sessions', label: 'Live Sessions', icon: 'video_camera_front' },
] as const;

export function ManagerShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { user, isAuthenticated, logout } = useAuth();
  const isManager = Boolean(user?.roles.includes('talent_manager'));

  const { data: profiles = [] } = useQuery({
    queryKey: ['portal-profiles'],
    queryFn: listAccessibleTalentProfiles,
    enabled: isAuthenticated && isManager,
    retry: false,
  });

  return (
    <ProtectedRoute
      requiredRoles={['talent_manager']}
      redirectTo="/login"
      fallbackHomeHref="/dashboard"
    >
      <RoleTopbar
        brandLabel="CelebrityForMe Manager"
        brandSub="Delegated Agency Desk"
        brandHref="/dashboard"
        navItems={MANAGER_NAV_ITEMS}
        accountHref="/celebrities"
        accountLabel="Assigned Celebrities"
        userEmail={user?.email}
        userName={user?.name}
        roleBadge="Talent Manager"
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
                  badge
                </span>
                Manager Workspace
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-caps text-label-caps font-bold uppercase">
                {profiles.length} Assigned Celebrity{profiles.length === 1 ? '' : 's'}
              </span>
            </div>
            <h1 className="font-headline-lg text-headline-lg-mobile md:text-headline-lg text-primary font-semibold tracking-tight">
              {title}
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant">{subtitle}</p>
          </div>
        </GlassCard>

        {children}
      </div>

      <MinimalPortalFooter label="manager.celebrityforme.com • Scoped Agency Operations Portal" />
    </ProtectedRoute>
  );
}
