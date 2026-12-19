import React from 'react';
import Link from 'next/link';
import { GlassCard } from '@cfm/ui/GlassCard';
import { MinimalPortalHeader } from '@cfm/ui/ShellPrimitives';

export default function ManagerRegisterBlockedPage() {
  return (
    <>
      <MinimalPortalHeader title="CelebrityForMe Manager" subtitle="Agency Coordinator" href="/login" />
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl flex justify-center">
        <GlassCard surface="2" specularRim className="w-full max-w-lg p-space-xl rounded-[1rem] text-center space-y-space-md">
          <div className="w-14 h-14 rounded-full bg-secondary-fixed/80 mx-auto flex items-center justify-center">
            <span className="material-symbols-outlined text-3xl text-secondary">group_off</span>
          </div>
          <h1 className="font-headline-md text-headline-md text-primary font-bold">
            Manager Registration Unavailable
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Managers are added by Celebrity account owners. Ask your celebrity owner to invite your email and grant scoped permissions.
          </p>
          <div className="pt-2 flex justify-center">
            <Link
              href="/login"
              className="px-6 py-3 rounded-full bg-primary text-on-primary text-xs font-bold"
            >
              Go to Manager Login
            </Link>
          </div>
        </GlassCard>
      </div>
    </>
  );
}
