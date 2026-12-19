'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  completePasswordResetWithOtp,
  requestPasswordResetOtp,
  requestRegistrationOtp,
  verifyPasswordResetOtp,
  verifyRegistrationOtp,
} from '@cfm/api/authOtp';
import { ApiClientError } from '@cfm/api/apiClient';
import { useAuth } from '@cfm/api/AuthContext';
import { GlassCard } from './GlassCard';

const INPUT_CLASS =
  'w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/70 border border-white/85 focus:outline-none focus:border-gold-amber focus:ring-4 focus:ring-gold-amber/15 text-on-surface';

export interface EmailOtpRegistrationProps {
  nameLabel?: string;
  namePlaceholder?: string;
  nameRequired?: boolean;
  emailLabel?: string;
  emailPlaceholder?: string;
  submitLabel?: string;
  submittingLabel?: string;
  onCompleted: (details: { email: string; name: string }) => void;
}

export function EmailOtpRegistrationSteps({
  nameLabel = 'Full Name',
  namePlaceholder = 'Srinivas & Arvind',
  nameRequired = false,
  emailLabel = 'Email Address',
  emailPlaceholder = 'patron@imperialclub.in',
  submitLabel = 'Activate Account',
  submittingLabel = 'Creating Verified Account...',
  onCompleted,
}: EmailOtpRegistrationProps) {
  const { completeEmailRegistration } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [registrationToken, setRegistrationToken] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const stepLabels = ['1. Email', '2. Verify OTP', '3. Set Password'];

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setLoading(true);
    try {
      const normalized = email.trim().toLowerCase();
      setEmail(normalized);
      const res = await requestRegistrationOtp(normalized);
      setStatusMessage(res.message);
      setStep(2);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : 'Unable to send verification code.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setLoading(true);
    try {
      const res = await requestRegistrationOtp(email.trim().toLowerCase());
      setStatusMessage(res.message);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : 'Unable to resend verification code.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setLoading(true);
    try {
      const res = await verifyRegistrationOtp(email.trim().toLowerCase(), otp.trim());
      setRegistrationToken(res.registrationToken);
      setStatusMessage('Email verified! Set your password below to complete registration.');
      setStep(3);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : 'Invalid or expired verification code.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      await completeEmailRegistration({
        email: normalizedEmail,
        registrationToken,
        password,
        confirmPassword,
        ...(name.trim() ? { name: name.trim() } : {}),
      });
      onCompleted({ email: normalizedEmail, name: name.trim() });
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : 'Unable to complete registration.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-space-md">
      <div className="grid grid-cols-3 gap-2">
        {stepLabels.map((label, idx) => {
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

      {statusMessage && (
        <div className="p-space-sm rounded-[0.5rem] bg-secondary-fixed/70 border border-secondary-container text-on-secondary-fixed font-body-sm text-xs">
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div className="p-space-sm rounded-[0.5rem] bg-error-container text-on-error-container font-body-sm text-body-sm">
          {errorMessage}
        </div>
      )}

      {step === 1 && (
        <form className="space-y-space-md" onSubmit={handleRequestOtp}>
          <div className="space-y-1">
            <label
              htmlFor="otp-reg-email"
              className="font-label-md text-label-md text-on-surface font-semibold block"
            >
              {emailLabel}
            </label>
            <input
              id="otp-reg-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={emailPlaceholder}
              className={INPUT_CLASS}
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-full bg-primary-container hover:bg-primary text-white font-label-lg text-label-lg font-bold shadow-[0_8px_20px_-4px_rgba(15,82,68,0.35)] transition-all disabled:opacity-60"
          >
            {loading ? 'Sending Verification Code...' : 'Send 6-Digit Email OTP'}
          </button>
        </form>
      )}

      {step === 2 && (
        <form className="space-y-space-md" onSubmit={handleVerifyOtp}>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-on-surface-variant mb-1">
              <span>Sent to {email}</span>
              <button
                type="button"
                onClick={() => {
                  setOtp('');
                  setErrorMessage(null);
                  setStatusMessage(null);
                  setStep(1);
                }}
                className="text-primary font-semibold underline"
              >
                Change email
              </button>
            </div>
            <label
              htmlFor="otp-reg-code"
              className="font-label-md text-label-md text-on-surface font-semibold block"
            >
              6-Digit Email OTP
            </label>
            <input
              id="otp-reg-code"
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              required
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="123456"
              className={`${INPUT_CLASS} tracking-[0.35em] text-center font-bold`}
            />
          </div>
          <button
            type="submit"
            disabled={loading || otp.length !== 6}
            className="w-full py-3.5 rounded-full bg-primary-container hover:bg-primary text-white font-label-lg text-label-lg font-bold shadow-[0_8px_20px_-4px_rgba(15,82,68,0.35)] transition-all disabled:opacity-60"
          >
            {loading ? 'Verifying OTP...' : 'Verify Email Code'}
          </button>
          <div className="text-center">
            <button
              type="button"
              disabled={loading}
              onClick={handleResendOtp}
              className="text-xs text-primary font-semibold underline disabled:opacity-50"
            >
              Resend 6-digit code
            </button>
          </div>
        </form>
      )}

      {step === 3 && (
        <form className="space-y-space-md" onSubmit={handleComplete}>
          <div className="space-y-1">
            <label
              htmlFor="otp-reg-name"
              className="font-label-md text-label-md text-on-surface font-semibold block"
            >
              {nameLabel}
            </label>
            <input
              id="otp-reg-name"
              type="text"
              required={nameRequired}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={namePlaceholder}
              className={INPUT_CLASS}
            />
          </div>
          <div className="space-y-1">
            <label
              htmlFor="otp-reg-password"
              className="font-label-md text-label-md text-on-surface font-semibold block"
            >
              Password (min 8 characters)
            </label>
            <input
              id="otp-reg-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={INPUT_CLASS}
            />
          </div>
          <div className="space-y-1">
            <label
              htmlFor="otp-reg-confirm-password"
              className="font-label-md text-label-md text-on-surface font-semibold block"
            >
              Confirm Password
            </label>
            <input
              id="otp-reg-confirm-password"
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••"
              className={INPUT_CLASS}
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-full bg-primary-container hover:bg-primary text-white font-label-lg text-label-lg font-bold shadow-[0_8px_20px_-4px_rgba(15,82,68,0.35)] transition-all disabled:opacity-60"
          >
            {loading ? submittingLabel : submitLabel}
          </button>
        </form>
      )}
    </div>
  );
}

export interface ForgotPasswordOtpFlowProps {
  portalLabel: string;
  loginHref?: string;
}

export function ForgotPasswordOtpFlow({
  portalLabel,
  loginHref = '/login',
}: ForgotPasswordOtpFlowProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const stepLabels = ['1. Email', '2. Verify OTP', '3. New Password'];

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setLoading(true);
    try {
      const normalized = email.trim().toLowerCase();
      setEmail(normalized);
      const res = await requestPasswordResetOtp(normalized);
      setStatusMessage(res.message);
      setStep(2);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : 'Unable to send password reset code.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setLoading(true);
    try {
      const res = await verifyPasswordResetOtp(email.trim().toLowerCase(), otp.trim());
      setResetToken(res.resetToken);
      setStatusMessage('Verification confirmed. Choose a new password below.');
      setStep(3);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : 'Invalid or expired password reset OTP.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await completePasswordResetWithOtp({
        email: email.trim().toLowerCase(),
        resetToken,
        password,
        confirmPassword,
      });
      setStatusMessage('Password updated successfully. All prior sessions were signed out.');
      setStep(4);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : 'Unable to complete password reset.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <GlassCard surface="2" specularRim className="w-full max-w-md p-space-xl rounded-[1rem]">
      <div className="space-y-2 mb-space-md text-center">
        <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
          {portalLabel}
        </span>
        <h1 className="font-headline-md text-headline-md text-primary font-bold">
          Reset Password
        </h1>
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          Verify your email address with a 6-digit OTP before setting a new password.
        </p>
      </div>

      {step <= 3 && (
        <div className="grid grid-cols-3 gap-2 mb-space-md">
          {stepLabels.map((label, idx) => {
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
      )}

      {statusMessage && (
        <div className="mb-space-md p-space-sm rounded-[0.5rem] bg-secondary-fixed/70 border border-secondary-container text-on-secondary-fixed font-body-sm text-xs">
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div className="mb-space-md p-space-sm rounded-[0.5rem] bg-error-container text-on-error-container font-body-sm text-body-sm">
          {errorMessage}
        </div>
      )}

      {step === 1 && (
        <form className="space-y-space-md" onSubmit={handleRequestOtp}>
          <div className="space-y-1">
            <label
              htmlFor="forgot-email"
              className="font-label-md text-label-md text-on-surface font-semibold block"
            >
              Registered Email Address
            </label>
            <input
              id="forgot-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@celebrityforme.dev"
              className={INPUT_CLASS}
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-full bg-primary hover:bg-primary-container text-on-primary font-label-lg text-label-lg font-bold shadow-lg transition-all disabled:opacity-60"
          >
            {loading ? 'Sending Reset OTP...' : 'Send Reset OTP'}
          </button>
        </form>
      )}

      {step === 2 && (
        <form className="space-y-space-md" onSubmit={handleVerifyOtp}>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-on-surface-variant mb-1">
              <span>Sent to {email}</span>
              <button
                type="button"
                onClick={() => {
                  setOtp('');
                  setErrorMessage(null);
                  setStatusMessage(null);
                  setStep(1);
                }}
                className="text-primary font-semibold underline"
              >
                Change email
              </button>
            </div>
            <label
              htmlFor="forgot-otp"
              className="font-label-md text-label-md text-on-surface font-semibold block"
            >
              6-Digit Reset OTP
            </label>
            <input
              id="forgot-otp"
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              required
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="123456"
              className={`${INPUT_CLASS} tracking-[0.35em] text-center font-bold`}
            />
          </div>
          <button
            type="submit"
            disabled={loading || otp.length !== 6}
            className="w-full py-3.5 rounded-full bg-primary hover:bg-primary-container text-on-primary font-label-lg text-label-lg font-bold shadow-lg transition-all disabled:opacity-60"
          >
            {loading ? 'Verifying OTP...' : 'Verify Reset Code'}
          </button>
        </form>
      )}

      {step === 3 && (
        <form className="space-y-space-md" onSubmit={handleCompleteReset}>
          <div className="space-y-1">
            <label
              htmlFor="forgot-password"
              className="font-label-md text-label-md text-on-surface font-semibold block"
            >
              New Password (min 8 characters)
            </label>
            <input
              id="forgot-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={INPUT_CLASS}
            />
          </div>
          <div className="space-y-1">
            <label
              htmlFor="forgot-confirm-password"
              className="font-label-md text-label-md text-on-surface font-semibold block"
            >
              Confirm New Password
            </label>
            <input
              id="forgot-confirm-password"
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••"
              className={INPUT_CLASS}
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-full bg-primary hover:bg-primary-container text-on-primary font-label-lg text-label-lg font-bold shadow-lg transition-all disabled:opacity-60"
          >
            {loading ? 'Updating Password...' : 'Save New Password'}
          </button>
        </form>
      )}

      {step === 4 && (
        <div className="pt-2 text-center">
          <Link
            href={loginHref}
            className="inline-block w-full py-3.5 rounded-full bg-primary hover:bg-primary-container text-on-primary font-label-lg text-label-lg font-bold shadow-lg"
          >
            Return to Sign In
          </Link>
        </div>
      )}

      {step < 4 && (
        <p className="mt-space-md text-center font-body-sm text-body-sm text-on-surface-variant">
          Remembered your password?{' '}
          <Link href={loginHref} className="text-primary font-semibold underline decoration-gold-amber">
            Back to Sign In
          </Link>
        </p>
      )}
    </GlassCard>
  );
}
