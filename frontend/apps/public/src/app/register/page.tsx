'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { GlassCard } from '@cfm/ui/GlassCard';
import { EmailOtpRegistrationSteps } from '@cfm/ui/OtpAuthFlows';

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next') || '/discover';

  return (
    <GlassCard surface="2" specularRim className="w-full max-w-md p-space-xl rounded-[1rem]">
      <div className="space-y-2 mb-space-md text-center">
        <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
          Patron Enrollment
        </span>
        <h1 className="font-headline-md text-headline-md text-primary font-bold">
          Customer Registration
        </h1>
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          Verify your email via OTP first, then set your password to unlock patron bookings.
        </p>
      </div>

      <div className="mb-space-md p-3 rounded-[0.75rem] bg-secondary-fixed/70 border border-secondary-container text-on-secondary-fixed text-xs leading-relaxed flex items-start gap-2">
        <span className="material-symbols-outlined text-base text-secondary shrink-0 mt-0.5">
          verified
        </span>
        <span>
          <strong>Email Verification Required:</strong> We send a 6-digit OTP to confirm your email
          before creating your Patron account.
        </span>
      </div>

      <EmailOtpRegistrationSteps
        nameLabel="Full Name (Optional)"
        namePlaceholder="Srinivas & Arvind"
        emailLabel="Email Address"
        emailPlaceholder="patron@imperialclub.in"
        submitLabel="Activate Patron Membership"
        submittingLabel="Creating Verified Account..."
        onCompleted={() => {
          const safeTarget = nextPath.startsWith('/') ? nextPath : '/discover';
          router.push(safeTarget);
        }}
      />

      <p className="mt-space-md text-center font-body-sm text-body-sm text-on-surface-variant">
        Already registered?{' '}
        <Link
          href={nextPath !== '/discover' ? `/login?next=${encodeURIComponent(nextPath)}` : '/login'}
          className="text-primary font-semibold underline decoration-gold-amber"
        >
          Sign In
        </Link>
      </p>
    </GlassCard>
  );
}

export default function RegisterPage() {
  return (
    <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl flex justify-center">
      <Suspense
        fallback={
          <GlassCard surface="1" className="px-space-xl py-space-lg">
            Loading Registration...
          </GlassCard>
        }
      >
        <RegisterForm />
      </Suspense>
    </div>
  );
}
