import React from 'react';
import Link from 'next/link';
import { GlassCard } from '@cfm/ui/GlassCard';
import { MinimalPortalHeader } from '@cfm/ui/ShellPrimitives';

export default function AdminRegisterBlockedPage() {
  return (
    <>
      <MinimalPortalHeader title="CelebrityForMe Admin" subtitle="Sovereign Governance" href="/login" />
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl flex justify-center">
        <GlassCard surface="2" specularRim className="w-full max-w-lg p-space-xl rounded-[1rem] text-center space-y-space-md">
          <div className="w-14 h-14 rounded-full bg-secondary-fixed/80 mx-auto flex items-center justify-center">
            <span className="material-symbols-outlined text-3xl text-secondary">shield_lock</span>
          </div>
          <h1 className="font-headline-md text-headline-md text-primary font-bold">
            Admin Registration Disabled
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Admin accounts are created via CLI. Public registration is disabled; contact your operations administrator for CLI clearance.
          </p>
          <div className="pt-2 flex justify-center">
            <Link
              href="/login"
              className="px-6 py-3 rounded-full bg-primary text-on-primary text-xs font-bold"
            >
              Go to Admin Login
            </Link>
          </div>
        </GlassCard>
      </div>
    </>
  );
}
