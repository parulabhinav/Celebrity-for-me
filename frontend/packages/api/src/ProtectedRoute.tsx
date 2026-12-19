'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from './AuthContext';

export const ADMIN_ROLES = [
  'super_admin',
  'ops_admin',
  'trust_admin',
  'finance_admin',
  'support_admin',
] as const;

export const PORTAL_ROLES = [
  'talent',
  'talent_manager',
  ...ADMIN_ROLES,
] as const;

export function hasAdminRole(roles: string[] | undefined): boolean {
  if (!roles) return false;
  return roles.some((role) => (ADMIN_ROLES as readonly string[]).includes(role));
}

export function hasPortalRole(roles: string[] | undefined): boolean {
  if (!roles) return false;
  return roles.some((role) => (PORTAL_ROLES as readonly string[]).includes(role));
}

export function isTalentManagerOnly(roles: string[] | undefined): boolean {
  if (!roles) return false;
  return (
    roles.includes('talent_manager') &&
    !roles.includes('talent') &&
    !hasAdminRole(roles)
  );
}

export function isStrictCustomerOnly(roles: string[] | undefined): boolean {
  if (!roles) return false;
  return (
    roles.includes('customer') &&
    !roles.includes('talent') &&
    !roles.includes('talent_manager') &&
    !hasAdminRole(roles)
  );
}

export interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredRole?: string;
  requiredRoles?: readonly string[];
  ownerOnly?: boolean;
  redirectTo?: string;
  fallbackHomeHref?: string;
}

export function ProtectedRoute({
  children,
  requiredRole,
  requiredRoles,
  ownerOnly = false,
  redirectTo = '/login',
  fallbackHomeHref = '/dashboard',
}: ProtectedRouteProps) {
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const allowedRoles = requiredRoles
    ? [...requiredRoles]
    : requiredRole
      ? [requiredRole]
      : null;

  const roleAllowed = !allowedRoles || allowedRoles.some((r) => user?.roles.includes(r));

  useEffect(() => {
    if (isLoading) return;

    if (!isAuthenticated) {
      const nextParam = pathname ? `?next=${encodeURIComponent(pathname)}` : '';
      router.replace(`${redirectTo}${nextParam}`);
    }
  }, [isAuthenticated, isLoading, pathname, redirectTo, router]);

  if (isLoading) {
    return (
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl flex justify-center">
        <div className="glass-surface-1 rounded-xl px-space-xl py-space-lg flex items-center gap-3">
          <span className="w-2.5 h-2.5 rounded-full bg-secondary animate-ping" />
          <span className="font-label-md text-label-md text-primary">
            Verifying Imperial Credentials...
          </span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  if (!roleAllowed) {
    return (
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl">
        <div className="glass-surface-2 rounded-xl p-space-xl max-w-lg mx-auto text-center space-y-4">
          <span className="material-symbols-outlined text-4xl text-error">gpp_bad</span>
          <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
            Access Clearance Required
          </h2>
          <p className="font-body-md text-body-md text-on-surface-variant">
            This portal requires{' '}
            <span className="font-semibold text-primary">{allowedRoles?.join(' / ')}</span>{' '}
            authorization. Please sign in with an authorized account for this app.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.push(redirectTo);
              }}
              className="px-5 py-2.5 rounded-full bg-primary text-on-primary font-label-md text-label-md font-bold"
            >
              Sign Out &amp; Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (ownerOnly && isTalentManagerOnly(user?.roles)) {
    return (
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl">
        <div className="glass-surface-2 rounded-xl p-space-xl max-w-lg mx-auto text-center space-y-4">
          <span className="material-symbols-outlined text-4xl text-error">lock</span>
          <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
            Permission Denied
          </h2>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Only the celebrity account owner can access payout earnings, bank account settings, or
            manager authorizations.
          </p>
          <Link
            href={fallbackHomeHref}
            className="inline-flex px-5 py-2.5 rounded-full bg-primary text-on-primary font-label-md text-label-md font-bold"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
