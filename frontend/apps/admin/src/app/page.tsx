'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@cfm/api/AuthContext';
import { hasAdminRole } from '@cfm/api/ProtectedRoute';
import { GlassCard } from '@cfm/ui/GlassCard';
import { MinimalPortalHeader } from '@cfm/ui/ShellPrimitives';

export default function AdminRootPage() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    if (isAuthenticated && hasAdminRole(user?.roles)) {
      router.replace('/dashboard');
    } else {
      router.replace('/login');
    }
  }, [isAuthenticated, isLoading, router, user]);

  return (
    <>
      <MinimalPortalHeader title="CelebrityForMe Admin" subtitle="Sovereign Governance" href="/login" />
      <div className="max-w-[1360px] mx-auto px-margin py-space-2xl flex justify-center">
        <GlassCard surface="1" className="px-space-xl py-space-lg">
          Routing to Governance Console...
        </GlassCard>
      </div>
    </>
  );
}
