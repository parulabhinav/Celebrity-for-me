'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@cfm/api/AuthContext';
import { GlassCard } from '@cfm/ui/GlassCard';
import {
  createTalentProfile,
  initTalentAccount,
  submitTalentVerification,
} from '@cfm/api/portal';
import { ApiClientError } from '@cfm/api/apiClient';
import { MinimalPortalHeader } from '@cfm/ui/ShellPrimitives';

export default function CelebrityRegisterPage() {
  const router = useRouter();
  const { register, refreshUser } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [legalName, setLegalName] = useState('');
  const [agencyName, setAgencyName] = useState('');

  const [displayName, setDisplayName] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');

  const [panOrIdRef, setPanOrIdRef] = useState('');
  const [mandateNotes, setMandateNotes] = useState('');

  const handleStep1 = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await register({ name: name.trim() || undefined, email: email.trim(), password });
      setDisplayName((prev) => prev || name.trim());
      setLegalName((prev) => prev || name.trim());
      setStep(2);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Account registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleStep2 = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await initTalentAccount(legalName.trim());
      await refreshUser();
      setStep(3);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to initialize talent account.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleStep3 = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await createTalentProfile({
        displayName: displayName.trim(),
        headline: headline.trim() || undefined,
        bio: bio.trim() || undefined,
        isPrimary: true,
        isDiscoverable: true,
      });
      setStep(4);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to create talent profile.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleStep4 = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await submitTalentVerification({
        submittedPayload: {
          legalName: legalName.trim(),
          stageName: displayName.trim(),
          agencyName: agencyName.trim() || 'Independent Representation',
          panOrIdentityRef: panOrIdRef.trim(),
          mandateNotes: mandateNotes.trim() || 'Direct talent onboarding submission',
        },
        documentAssetIds: ['kyc-pilot-submission'],
      });
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to submit KYC dossier.');
    } finally {
      setLoading(false);
    }
  };

  const steps = ['1. Account', '2. Legal Entity', '3. Public Profile', '4. KYC Mandate'];

  return (
    <>
      <MinimalPortalHeader title="CelebrityForMe Portal" subtitle="Talent Onboarding & KYC" href="/login" />
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-xl flex justify-center">
      <GlassCard surface="2" specularRim className="w-full max-w-xl p-space-xl rounded-[1rem]">
        <div className="space-y-2 mb-space-lg text-center">
          <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
            Celebrity Onboarding &amp; KYC
          </span>
          <h1 className="font-headline-md text-headline-md text-primary font-bold">
            Join the Celebrity Portal
          </h1>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            Account status remains pending review until an administrator approves your KYC dossier.
          </p>
        </div>

        <div className="grid grid-cols-4 gap-2 mb-space-lg">
          {steps.map((label, idx) => {
            const active = step === idx + 1;
            const done = step > idx + 1;
            return (
              <div
                key={label}
                className={`px-2 py-2 rounded-[0.5rem] text-center font-label-caps text-[10px] uppercase font-bold ${
                  active
                    ? 'bg-primary text-on-primary shadow-sm'
                    : done
                      ? 'bg-secondary-fixed text-on-secondary-fixed'
                      : 'bg-surface-container-low text-on-surface-variant'
                }`}
              >
                {label}
              </div>
            );
          })}
        </div>

        {error && (
          <div className="mb-space-md p-space-sm rounded-[0.5rem] bg-error-container text-on-error-container font-body-sm text-body-sm">
            {error}
          </div>
        )}

        {step === 1 && (
          <form onSubmit={handleStep1} className="space-y-space-md">
            <div>
              <label className="font-label-md text-label-md text-on-surface font-semibold block mb-1">
                Celebrity / Representative Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Vijay Deverakonda"
                className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85"
              />
            </div>
            <div>
              <label className="font-label-md text-label-md text-on-surface font-semibold block mb-1">
                Work / Agency Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="talent@agency.in"
                className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85"
              />
            </div>
            <div>
              <label className="font-label-md text-label-md text-on-surface font-semibold block mb-1">
                Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-full bg-primary text-on-primary font-label-lg font-bold"
            >
              {loading ? 'Creating Talent Login...' : 'Continue to Legal Entity →'}
            </button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleStep2} className="space-y-space-md">
            <div>
              <label className="font-label-md text-label-md text-on-surface font-semibold block mb-1">
                Legal Name (PAN / Passport / Production House)
              </label>
              <input
                type="text"
                required
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="Deverakonda Entertainment LLP"
                className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85"
              />
            </div>
            <div>
              <label className="font-label-md text-label-md text-on-surface font-semibold block mb-1">
                Representing Agency / Studio Name (Optional)
              </label>
              <input
                type="text"
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
                placeholder="Direct Representation"
                className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-full bg-primary text-on-primary font-label-lg font-bold"
            >
              {loading ? 'Initializing Talent Account...' : 'Continue to Public Profile →'}
            </button>
          </form>
        )}

        {step === 3 && (
          <form onSubmit={handleStep3} className="space-y-space-md">
            <div>
              <label className="font-label-md text-label-md text-on-surface font-semibold block mb-1">
                Public Stage / Display Name
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Vijay Deverakonda"
                className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85"
              />
            </div>
            <div>
              <label className="font-label-md text-label-md text-on-surface font-semibold block mb-1">
                Headline
              </label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Actor & Youth Icon • Hyderabad"
                className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85"
              />
            </div>
            <div>
              <label className="font-label-md text-label-md text-on-surface font-semibold block mb-1">
                Short Bio
              </label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Introduce your work and sanctioned patron moments..."
                className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-full bg-primary text-on-primary font-label-lg font-bold"
            >
              {loading ? 'Saving Primary Profile...' : 'Continue to KYC Verification →'}
            </button>
          </form>
        )}

        {step === 4 && (
          <form onSubmit={handleStep4} className="space-y-space-md">
            <div>
              <label className="font-label-md text-label-md text-on-surface font-semibold block mb-1">
                Government ID / PAN Reference Number
              </label>
              <input
                type="text"
                required
                value={panOrIdRef}
                onChange={(e) => setPanOrIdRef(e.target.value)}
                placeholder="ABCDE1234F or Official Agency Letter Ref"
                className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85"
              />
            </div>
            <div>
              <label className="font-label-md text-label-md text-on-surface font-semibold block mb-1">
                Agency Authorization &amp; Mandate Notes
              </label>
              <textarea
                rows={3}
                value={mandateNotes}
                onChange={(e) => setMandateNotes(e.target.value)}
                placeholder="Official social link or agency signatory confirmation..."
                className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-full bg-primary text-on-primary font-label-lg font-bold"
            >
              {loading ? 'Submitting KYC Dossier...' : 'Submit KYC & Enter Portal'}
            </button>
          </form>
        )}

        <p className="mt-space-md text-center font-body-sm text-body-sm text-on-surface-variant">
          Already registered as a Celebrity?{' '}
          <Link href="/login" className="text-primary font-bold underline">
            Celebrity Sign In
          </Link>
        </p>
      </GlassCard>
      </div>
    </>
  );
}
