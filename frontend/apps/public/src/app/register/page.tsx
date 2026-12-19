'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@cfm/api/AuthContext';
import { ApiClientError } from '@cfm/api/apiClient';
import { GlassCard } from '@cfm/ui/GlassCard';

function RegisterForm() {
  const { register } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next') || '/discover';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await register({ name: name || undefined, email, password });
      const safeTarget = nextPath.startsWith('/') ? nextPath : '/discover';
      router.push(safeTarget);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Unable to complete registration.');
      }
    } finally {
      setSubmitting(false);
    }
  };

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
          Create your patron membership to book verified celebrities and enter live chambers.
        </p>
      </div>

      <div className="mb-space-md p-3 rounded-[0.75rem] bg-secondary-fixed/70 border border-secondary-container text-on-secondary-fixed text-xs leading-relaxed flex items-start gap-2">
        <span className="material-symbols-outlined text-base text-secondary shrink-0 mt-0.5">
          verified
        </span>
        <span>
          <strong>Private Beta Access:</strong> Customer Registration is currently in private beta.
          Submit below to activate your account immediately or reserve priority access.
        </span>
      </div>

      {errorMessage && (
        <div className="mb-space-md p-space-sm rounded-[0.5rem] bg-error-container text-on-error-container font-body-sm text-body-sm">
          {errorMessage}
        </div>
      )}

      <form className="space-y-space-md" onSubmit={handleSubmit}>
        <div className="space-y-1">
          <label
            htmlFor="register-name"
            className="font-label-md text-label-md text-on-surface font-semibold block"
          >
            Full Name
          </label>
          <input
            id="register-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Srinivas & Arvind"
            className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85 focus:outline-none focus:border-gold-amber focus:ring-4 focus:ring-gold-amber/15 text-on-surface"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor="register-email"
            className="font-label-md text-label-md text-on-surface font-semibold block"
          >
            Email Address
          </label>
          <input
            id="register-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="patron@imperialclub.in"
            className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85 focus:outline-none focus:border-gold-amber focus:ring-4 focus:ring-gold-amber/15 text-on-surface"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor="register-password"
            className="font-label-md text-label-md text-on-surface font-semibold block"
          >
            Password (min 8 characters)
          </label>
          <input
            id="register-password"
            type="password"
            required
            minLength={8}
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
          {submitting ? 'Creating Account...' : 'Activate Patron Membership'}
        </button>
      </form>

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
