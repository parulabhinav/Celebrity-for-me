'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@cfm/api/AuthContext';
import { ApiClientError } from '@cfm/api/apiClient';
import { GlassCard } from '@cfm/ui/GlassCard';
import { MinimalPortalHeader } from '@cfm/ui/ShellPrimitives';

function ManagerLoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await login({
        email,
        password,
        expectedRole: 'manager',
      });

      if (nextPath && nextPath.startsWith('/') && nextPath !== '/login') {
        router.push(nextPath);
      } else {
        router.push('/dashboard');
      }
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to sign in to Talent Manager workspace.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassCard surface="2" specularRim className="w-full max-w-md p-space-xl rounded-[1rem]">
      <div className="space-y-2 mb-space-lg text-center">
        <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
          Delegated Talent Coordinator Gate
        </span>
        <h1 className="font-headline-md text-headline-md text-primary font-bold">
          Manager Portal Sign In
        </h1>
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          Sign in with manager credentials assigned by your celebrity account owner.
        </p>
      </div>

      {errorMessage && (
        <div className="mb-space-md p-space-sm rounded-[0.5rem] bg-error-container text-on-error-container font-body-sm text-body-sm">
          {errorMessage}
        </div>
      )}

      <form className="space-y-space-md" onSubmit={handleSubmit}>
        <div className="space-y-1">
          <label
            htmlFor="mgr-email"
            className="font-label-md text-label-md text-on-surface font-semibold block"
          >
            Manager Email
          </label>
          <input
            id="mgr-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="manager@celebrityforme.dev"
            className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85 focus:outline-none focus:border-gold-amber focus:ring-4 focus:ring-gold-amber/15 text-on-surface"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label
              htmlFor="mgr-password"
              className="font-label-md text-label-md text-on-surface font-semibold block"
            >
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs text-primary font-semibold underline decoration-gold-amber"
            >
              Forgot password?
            </Link>
          </div>
          <input
            id="mgr-password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85 focus:outline-none focus:border-gold-amber focus:ring-4 focus:ring-gold-amber/15 text-on-surface"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3.5 rounded-full bg-primary hover:bg-primary-container text-on-primary font-label-lg text-label-lg font-bold shadow-lg transition-all disabled:opacity-60"
        >
          {submitting ? 'Verifying Manager Link...' : 'Enter Manager Workspace'}
        </button>
      </form>

      <p className="mt-space-md pt-space-md border-t border-outline-variant/25 text-center font-body-sm text-xs text-on-surface-variant">
        Managers are added by Celebrity account owners. Public registration is disabled.
      </p>
    </GlassCard>
  );
}

export default function ManagerLoginPage() {
  return (
    <>
      <MinimalPortalHeader title="CelebrityForMe Manager" subtitle="Agency Coordinator" href="/login" />
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl flex justify-center">
        <Suspense
          fallback={
            <GlassCard surface="1" className="px-space-xl py-space-lg">
              Loading Manager Sign In...
            </GlassCard>
          }
        >
          <ManagerLoginForm />
        </Suspense>
      </div>
    </>
  );
}
