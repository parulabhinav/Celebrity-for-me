'use client';

import React, { useEffect, useState } from 'react';
import { ProtectedRoute } from '@cfm/api/ProtectedRoute';
import { GlassCard } from '@cfm/ui/GlassCard';
import { useAuth } from '@cfm/api/AuthContext';
import {
  completePasswordReset,
  getStoredPhone,
  requestPasswordResetOtp,
  setStoredPhone,
  updateMyDisplayName,
  verifyPasswordResetOtp,
} from '@cfm/api/profilePrefs';
import { ApiClientError } from '@cfm/api/apiClient';

function ProfileSettingsContent() {
  const { user, refreshUser } = useAuth();

  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileToast, setProfileToast] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Password change via email OTP reset flow
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [changingPassword, setChangingPassword] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name ?? '');
      setPhone(getStoredPhone(user.id));
    }
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileToast(null);
    setSavingProfile(true);
    try {
      const trimmedName = name.trim();
      if (!trimmedName) {
        setProfileError('Display name cannot be empty.');
        setSavingProfile(false);
        return;
      }
      await updateMyDisplayName(trimmedName);
      setStoredPhone(user?.id, phone);
      await refreshUser();
      setProfileToast('Profile settings saved successfully.');
    } catch (err) {
      setProfileError(
        err instanceof ApiClientError ? err.message : 'Failed to update profile.',
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRequestPasswordOtp = async () => {
    if (!user?.email) return;
    setPasswordError(null);
    setPasswordStatus(null);
    setChangingPassword(true);
    try {
      const res = await requestPasswordResetOtp(user.email);
      setOtpRequested(true);
      setPasswordStatus(res.message);
    } catch (err) {
      setPasswordError(
        err instanceof ApiClientError ? err.message : 'Unable to send OTP.',
      );
    } finally {
      setChangingPassword(false);
    }
  };

  const handlePasswordResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;
    setPasswordError(null);
    setPasswordStatus(null);
    setChangingPassword(true);
    try {
      const resetToken = await verifyPasswordResetOtp(user.email, otpCode.trim());
      await completePasswordReset({
        email: user.email,
        resetToken,
        newPassword,
      });
      setOtpCode('');
      setNewPassword('');
      setOtpRequested(false);
      setPasswordStatus('Password updated cleanly.');
    } catch (err) {
      setPasswordError(
        err instanceof ApiClientError ? err.message : 'Password change failed.',
      );
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-xl space-y-space-lg">
      <div>
        <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
          Account Governance
        </span>
        <h1 className="font-headline-lg text-headline-lg text-primary font-bold">
          Profile Settings
        </h1>
        <p className="font-body-md text-body-md text-on-surface-variant">
          Manage your patron display identity, contact preferences, and account password.
        </p>
      </div>

      {profileToast && (
        <div
          role="status"
          className="p-space-md rounded-[0.75rem] bg-primary-fixed/50 text-on-primary-fixed font-label-md text-label-md font-semibold flex items-center justify-between"
        >
          <span className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary">check_circle</span>
            {profileToast}
          </span>
          <button
            type="button"
            onClick={() => setProfileToast(null)}
            className="text-xs font-bold uppercase"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        {/* Left: Basic Profile Form */}
        <GlassCard
          surface="2"
          specularRim
          className="lg:col-span-7 rounded-[1rem] p-space-xl space-y-space-md shadow-xl"
        >
          <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
            Patron Identity
          </h2>

          {profileError && (
            <div className="p-space-sm rounded-[0.5rem] bg-error-container text-on-error-container font-body-sm">
              {profileError}
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="space-y-space-md">
            <div className="space-y-1">
              <label
                htmlFor="settings-name"
                className="font-label-md text-label-md text-on-surface font-semibold block"
              >
                Full Name
              </label>
              <input
                id="settings-name"
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/80 border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-gold-amber/40"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="settings-email"
                className="font-label-md text-label-md text-on-surface font-semibold block"
              >
                Email Address (Read-only)
              </label>
              <input
                id="settings-email"
                type="email"
                readOnly
                disabled
                value={user?.email ?? ''}
                className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container text-on-surface-variant cursor-not-allowed"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="settings-phone"
                className="font-label-md text-label-md text-on-surface font-semibold block"
              >
                Concierge Phone (Optional)
              </label>
              <input
                id="settings-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full px-4 py-3 rounded-[0.5rem] bg-surface-container-lowest/80 border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-gold-amber/40"
              />
              <span className="font-body-sm text-xs text-on-surface-variant block">
                Display name syncs to PostgreSQL via PATCH /api/v1/users/me; phone preference is
                stored locally in this browser.
              </span>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="px-7 py-3 rounded-full bg-primary hover:bg-primary-container text-on-primary font-label-lg text-label-lg font-bold shadow-md transition-all disabled:opacity-60"
            >
              {savingProfile ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        </GlassCard>

        {/* Right: Password Change Card */}
        <GlassCard
          surface="1"
          className="lg:col-span-5 rounded-[1rem] p-space-xl space-y-space-md shadow-lg"
        >
          <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
            Security &amp; Password
          </h2>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            Request a 6-digit email OTP to set a new password securely.
          </p>

          {passwordStatus && (
            <div className="p-space-sm rounded-[0.5rem] bg-primary-fixed/40 text-on-primary-fixed font-body-sm">
              {passwordStatus}
            </div>
          )}
          {passwordError && (
            <div className="p-space-sm rounded-[0.5rem] bg-error-container text-on-error-container font-body-sm">
              {passwordError}
            </div>
          )}

          {!otpRequested ? (
            <button
              type="button"
              disabled={changingPassword}
              onClick={() => void handleRequestPasswordOtp()}
              className="w-full py-3 rounded-full bg-surface-container hover:bg-surface-container-high text-primary font-label-md text-label-md font-bold transition-colors"
            >
              {changingPassword ? 'Requesting OTP...' : 'Request Password Reset OTP'}
            </button>
          ) : (
            <form onSubmit={handlePasswordResetSubmit} className="space-y-space-sm">
              <input
                type="text"
                required
                pattern="\d{6}"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="6-digit Email OTP"
                className="w-full px-4 py-2.5 rounded-[0.5rem] bg-surface-container-lowest border border-outline-variant/40 text-body-md"
              />
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 8 chars)"
                className="w-full px-4 py-2.5 rounded-[0.5rem] bg-surface-container-lowest border border-outline-variant/40 text-body-md"
              />
              <button
                type="submit"
                disabled={changingPassword}
                className="w-full py-3 rounded-full bg-primary text-on-primary font-label-md text-label-md font-bold"
              >
                {changingPassword ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          )}
        </GlassCard>
      </div>
    </div>
  );
}

export default function ProfileSettingsPage() {
  return (
    <ProtectedRoute>
      <ProfileSettingsContent />
    </ProtectedRoute>
  );
}
