'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { ADMIN_ROLES, ProtectedRoute } from '@cfm/api/ProtectedRoute';
import { useAuth } from '@cfm/api/AuthContext';
import { GlassCard } from '@cfm/ui/GlassCard';
import { RoleTopbar } from '@cfm/ui/RoleTopbar';
import { MinimalPortalFooter } from '@cfm/ui/ShellPrimitives';

const ADMIN_NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { href: '/verifications', label: 'Verifications', icon: 'verified_user' },
  { href: '/payout-banks', label: 'Payout Banks', icon: 'account_balance_wallet' },
  { href: '/disputes', label: 'Disputes', icon: 'gavel' },
  { href: '/ledger', label: 'Ledger', icon: 'account_balance' },
  { href: '/config', label: 'Config', icon: 'tune' },
  { href: '/audit-logs', label: 'Audit Logs', icon: 'history' },
  { href: '/accounts', label: 'Accounts', icon: 'manage_accounts' },
] as const;

export function AdminShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { user, logout } = useAuth();

  return (
    <ProtectedRoute
      requiredRoles={ADMIN_ROLES}
      redirectTo="/login"
      fallbackHomeHref="/dashboard"
    >
      <RoleTopbar
        brandLabel="CelebrityForMe Admin"
        brandSub="Sovereign Governance"
        brandHref="/dashboard"
        navItems={ADMIN_NAV_ITEMS}
        accountHref="/dashboard"
        accountLabel="Admin Dashboard"
        userEmail={user?.email}
        userName={user?.name}
        roleBadge={user?.roles[0]?.replace(/_/g, ' ') ?? 'Admin'}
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
                  shield_person
                </span>
                Sovereign Governance
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-caps text-label-caps font-bold uppercase">
                {user?.roles.join(', ') || 'Admin'}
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

      <MinimalPortalFooter label="admin.celebrityforme.com • Sovereign Governance Console" />
    </ProtectedRoute>
  );
}
