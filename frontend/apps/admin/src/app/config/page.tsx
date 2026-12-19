'use client';

import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { updatePlatformConfig } from '@cfm/api/admin';

interface ConfigFieldSpec {
  key: string;
  label: string;
  description: string;
  defaultValueJson: string;
}

const CONFIG_KEYS: ConfigFieldSpec[] = [
  {
    key: 'talent_response_ttl_hours',
    label: 'Talent Response SLA (Hours)',
    description: 'Hours allowed for talent/manager to accept or reject a paid booking (1–168).',
    defaultValueJson: '24',
  },
  {
    key: 'default_currency',
    label: 'Default Platform Currency',
    description: '3-letter ISO currency code string (e.g. "INR").',
    defaultValueJson: '"INR"',
  },
  {
    key: 'platform_fee_bps',
    label: 'Platform Commission (BPS)',
    description: 'Commission rate in basis points JSON object.',
    defaultValueJson: '{"default": 0, "status": "pending_owner_confirmation"}',
  },
  {
    key: 'inspection_window_hours',
    label: 'Inspection Window Hours',
    description: 'Per-service deliverable inspection window JSON map.',
    defaultValueJson:
      '{"personal_video_shoutout": 72, "social_media_promotion": 24, "brand_endorsement": 72, "live_appearance_event": 0}',
  },
];

export default function AdminConfigPage() {
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(CONFIG_KEYS.map((c) => [c.key, c.defaultValueJson])),
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  const updateMutation = useMutation({
    mutationFn: async ({ key, rawJson }: { key: string; rawJson: string }) => {
      const parsedValue = JSON.parse(rawJson);
      return updatePlatformConfig(key, parsedValue);
    },
    onSuccess: (cfg) => {
      setParseError(null);
      setStatusMessage(
        `Updated '${cfg.key}' → ${JSON.stringify(cfg.value)} (auto-logged by PostgreSQL trigger at ${new Date(cfg.updatedAt).toLocaleTimeString('en-IN')}).`,
      );
    },
  });

  const handleSave = (key: string) => {
    setParseError(null);
    setStatusMessage(null);
    try {
      JSON.parse(drafts[key] ?? '');
    } catch {
      setParseError(`Invalid JSON value for '${key}'.`);
      return;
    }
    updateMutation.mutate({ key, rawJson: drafts[key] ?? '' });
  };

  return (
    <AdminShell
      title="Platform Policy Configuration"
      subtitle="Update runtime system_configurations via PATCH /api/v1/admin/config/:key with automatic PostgreSQL audit history."
    >
      {statusMessage && (
        <div className="p-space-md rounded-[0.75rem] bg-primary-fixed/40 text-on-primary-fixed font-body-sm font-semibold">
          {statusMessage}
        </div>
      )}
      {(parseError || updateMutation.isError) && (
        <div className="p-space-md rounded-[0.75rem] bg-error-container text-on-error-container font-body-sm">
          {parseError ||
            (updateMutation.error instanceof Error
              ? updateMutation.error.message
              : 'Failed to update configuration')}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-space-lg">
        {CONFIG_KEYS.map((cfg) => (
          <GlassCard
            key={cfg.key}
            surface="1"
            specularRim
            className="rounded-[1rem] bg-surface-container-lowest/85 p-space-lg shadow-lg space-y-3"
          >
            <div>
              <span className="font-label-caps text-label-caps text-secondary uppercase font-bold">
                {cfg.key}
              </span>
              <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
                {cfg.label}
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant">{cfg.description}</p>
            </div>

            <textarea
              rows={3}
              value={drafts[cfg.key] ?? ''}
              onChange={(e) => setDrafts((prev) => ({ ...prev, [cfg.key]: e.target.value }))}
              className="w-full p-3 rounded-[0.5rem] bg-surface-container-low border border-outline-variant/40 font-mono text-xs text-on-surface"
            />

            <button
              type="button"
              disabled={updateMutation.isPending}
              onClick={() => handleSave(cfg.key)}
              className="px-5 py-2.5 rounded-full bg-primary hover:bg-primary-container text-white font-label-md text-label-md font-bold shadow-sm transition-colors disabled:opacity-60"
            >
              Save {cfg.key}
            </button>
          </GlassCard>
        ))}
      </div>
    </AdminShell>
  );
}
