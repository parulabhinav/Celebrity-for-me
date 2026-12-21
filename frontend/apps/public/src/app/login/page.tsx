'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@cfm/api/AuthContext';
import { ApiClientError } from '@cfm/api/apiClient';
import { GlassCard } from '@cfm/ui/GlassCard';

function CustomerLoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const explicitNext = searchParams.get('next');
  const reason = searchParams.get('reason');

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
        expectedRole: 'customer',
      });

      if (explicitNext && explicitNext.startsWith('/')) {
        router.push(explicitNext);
      } else {
        router.push('/discover');
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Unable to reach authentication service.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassCard surface="2" specularRim className="w-full max-w-md p-space-xl rounded-[1rem]">
      <div className="space-y-2 mb-space-lg text-center">
        <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
          Patron Marketplace Sign In
        </span>
        <h1 className="font-headline-md text-headline-md text-primary font-bold">
          Customer Sign In
        </h1>
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          Sign in to discover stars, manage your wishlist, and track concierge bookings.
        </p>
      </div>

      {reason === 'signin_required' && !errorMessage && (
        <div className="mb-space-md p-space-sm rounded-[0.5rem] bg-secondary-fixed/70 border border-secondary-container text-on-secondary-fixed font-body-sm text-body-sm">
          Please sign in to book your celebrity moment.
        </div>
      )}

      {errorMessage && (
        <div className="mb-space-md p-space-sm rounded-[0.5rem] bg-error-container text-on-error-container font-body-sm text-body-sm">
          {errorMessage}
        </div>
      )}

      <form className="space-y-space-md" onSubmit={handleSubmit}>
        <div className="space-y-1">
          <label
            htmlFor="login-email"
            className="font-label-md text-label-md text-on-surface font-semibold block"
          >
            Email Address
          </label>
          <input
            id="login-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="patron@celebrityforme.dev"
            className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85 focus:outline-none focus:border-gold-amber focus:ring-4 focus:ring-gold-amber/15 text-on-surface"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label
              htmlFor="login-password"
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
            id="login-password"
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
          className="w-full py-3.5 rounded-full bg-primary-container hover:bg-primary text-white font-label-lg text-label-lg font-bold shadow-[0_8px_20px_-4px_rgba(15,82,68,0.35)] transition-all disabled:opacity-60"
        >
          {submitting ? 'Authenticating...' : 'Enter Patron Marketplace'}
        </button>
      </form>

      <p className="mt-space-md text-center font-body-sm text-body-sm text-on-surface-variant">
        New to CelebrityForMe?{' '}
        <Link
          href={
            explicitNext
              ? `/register?next=${encodeURIComponent(explicitNext)}`
              : '/register'
          }
          className="text-primary font-semibold underline decoration-gold-amber"
        >
          Create Customer Account
        </Link>
      </p>
    </GlassCard>
  );
}

export default function LoginPage() {
  return (
    <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl flex justify-center">
      <Suspense
        fallback={
          <GlassCard surface="1" className="px-space-xl py-space-lg">
            Loading Customer Sign In...
          </GlassCard>
        }
      >
        <CustomerLoginForm />
      </Suspense>
    </div>
  );
}
