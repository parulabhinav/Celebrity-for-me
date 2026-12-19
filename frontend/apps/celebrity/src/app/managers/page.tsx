'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CelebrityShell } from '@/components/CelebrityShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { useAuth } from '@cfm/api/AuthContext';
import { hasAdminRole } from '@cfm/api/ProtectedRoute';
import {
  DELEGABLE_MANAGER_PERMISSIONS,
  inviteTalentManager,
  listAccessibleTalentProfiles,
  listTalentManagers,
  revokeTalentManager,
} from '@cfm/api/portal';

export default function PortalManagersPage() {
  const { user, isAuthenticated } = useAuth();
  const isOwner = Boolean(user?.roles.includes('talent'));
  const isAdmin = hasAdminRole(user?.roles);
  const queryClient = useQueryClient();

  const { data: profiles = [] } = useQuery({
    queryKey: ['portal-profiles'],
    queryFn: listAccessibleTalentProfiles,
    enabled: isAuthenticated,
    retry: false,
  });

  const { data: managers = [], isLoading } = useQuery({
    queryKey: ['portal-managers'],
    queryFn: listTalentManagers,
    enabled: isAuthenticated && (isOwner || isAdmin),
    retry: false,
  });

  const [managerName, setManagerName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [selectedProfileId, setSelectedProfileId] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<string[]>([
    'booking:read_own_scoped',
    'booking:communicate',
    'booking:upload_deliverable',
    'talent_availability:manage',
    'talent_profile:update_permitted',
  ]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const togglePermission = (code: string) => {
    setSelectedPerms((prev) =>
      prev.includes(code) ? prev.filter((p) => p !== code) : [...prev, code],
    );
  };

  const inviteMutation = useMutation({
    mutationFn: () =>
      inviteTalentManager({
        name: managerName.trim() || undefined,
        email: email.trim(),
        password: password.trim() || undefined,
        talentProfileId: selectedProfileId || undefined,
        permissions: selectedPerms,
      }),
    onSuccess: (created) => {
      setFeedback({
        type: 'success',
        text: created.createdNewUser
          ? `Created manager account for ${created.managerName ?? created.managerEmail} (${created.managerEmail}). They can now sign in at /login.`
          : `Authorized existing coordinator ${created.managerEmail ?? email}. They can now sign in at /login.`,
      });
      setManagerName('');
      setEmail('');
      setPassword('');
      queryClient.invalidateQueries({ queryKey: ['portal-managers'] });
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to add talent manager.',
      });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => revokeTalentManager(id),
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Manager access revoked immediately.' });
      queryClient.invalidateQueries({ queryKey: ['portal-managers'] });
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to revoke manager.',
      });
    },
  });

  return (
    <CelebrityShell
      title="Delegated Talent Managers"
      subtitle="Add or authorize agency coordinators with flat, least-privilege permissions. Payout banking, admin actions, and ownership transfer remain permanently locked out."
      ownerOnly
    >
      {feedback && (
        <div
          className={`p-space-md rounded-xl border text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-primary-fixed/80 border-primary/30 text-on-primary-fixed'
              : 'bg-error-container border-error/30 text-on-error-container'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
        {/* Invite / Create Manager Form */}
        <div className="lg:col-span-5">
          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
            <h2 className="font-display text-xl font-bold text-on-surface">
              Add / Authorize Manager
            </h2>
            <p className="font-body-sm text-xs text-on-surface-variant">
              Enter manager details below. If the email is new, provide a temporary password to create their manager login directly.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setFeedback(null);
                inviteMutation.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                  Manager Full Name
                </label>
                <input
                  type="text"
                  required
                  value={managerName}
                  onChange={(e) => setManagerName(e.target.value)}
                  placeholder="Arjun Rao (Talent Coordinator)"
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                  Manager Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="coordinator@agency.in"
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                  Temporary Password (min 8 chars for new account)
                </label>
                <input
                  type="password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Set password if new manager"
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                />
              </div>

              {profiles.length > 0 && (
                <div>
                  <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                    Profile Scope
                  </label>
                  <select
                    value={selectedProfileId}
                    onChange={(e) => setSelectedProfileId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs"
                  >
                    <option value="">All Accessible Talent Profiles</option>
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.displayName} (@{p.slug})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase text-on-surface-variant">
                  Flat Permissions ({selectedPerms.length} selected)
                </label>
                <div className="max-h-56 overflow-y-auto space-y-1.5 p-2 rounded-lg bg-surface-container-low/60 border border-outline-variant/25">
                  {DELEGABLE_MANAGER_PERMISSIONS.map((perm) => (
                    <label
                      key={perm.code}
                      className="flex items-start gap-2 text-xs cursor-pointer p-1 rounded hover:bg-white/60"
                    >
                      <input
                        type="checkbox"
                        checked={selectedPerms.includes(perm.code)}
                        onChange={() => togglePermission(perm.code)}
                        className="mt-0.5 accent-secondary"
                      />
                      <span>
                        <strong className="text-on-surface block">{perm.label}</strong>
                        <span className="font-mono text-[10px] text-on-surface-variant">
                          {perm.code}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
                <p className="text-[10px] text-on-surface-variant">
                  Prohibited: <code>payout:*</code>, <code>admin:*</code>, <code>talent_account:transfer_ownership</code>
                </p>
              </div>

              <button
                type="submit"
                disabled={inviteMutation.isPending || selectedPerms.length === 0}
                className="w-full py-2.5 rounded-full bg-secondary text-on-secondary text-xs font-bold disabled:opacity-50"
              >
                {inviteMutation.isPending ? 'Authorizing Manager...' : 'Add & Authorize Manager'}
              </button>
            </form>
          </GlassCard>
        </div>

        {/* Managers List */}
        <div className="lg:col-span-7">
          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
            <h2 className="font-display text-xl font-bold text-on-surface">
              Active Agency Coordinators
            </h2>
            {isLoading ? (
              <p className="text-sm text-on-surface-variant">Loading delegated managers...</p>
            ) : managers.length === 0 ? (
              <p className="text-xs text-on-surface-variant py-4">
                No managers assigned yet. Only you (the celebrity owner) have portal access.
              </p>
            ) : (
              <div className="space-y-3">
                {managers.map((mgr) => (
                  <div
                    key={mgr.id}
                    className="p-4 rounded-lg bg-surface-container-low/70 border border-outline-variant/25 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-display text-base font-bold text-on-surface">
                          {mgr.managerName ? `${mgr.managerName} (${mgr.managerEmail})` : mgr.managerEmail ?? mgr.managerUserId}
                        </p>
                        <span className="inline-block px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed text-[10px] font-bold uppercase">
                          {mgr.status}
                        </span>
                      </div>
                      {mgr.status !== 'revoked' && (
                        <button
                          type="button"
                          disabled={revokeMutation.isPending}
                          onClick={() => revokeMutation.mutate(mgr.id)}
                          className="px-3.5 py-1.5 rounded-full bg-error-container text-on-error-container text-xs font-bold"
                        >
                          Revoke Access
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {mgr.permissions.map((perm) => (
                        <span
                          key={perm}
                          className="px-2 py-0.5 rounded bg-surface-container-high font-mono text-[10px] text-on-surface-variant"
                        >
                          {perm}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      </div>
    </CelebrityShell>
  );
}
