'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { listPlatformConfigs, updatePlatformConfig } from '@cfm/api/admin';

interface ConfigFieldSpec {
  key: string;
  label: string;
  description: string;
  defaultValueJson: string;
}

const OTHER_CONFIG_KEYS: ConfigFieldSpec[] = [
  {
    key: 'talent_response_deadline_hours',
    label: 'Booking Response Deadline (Hours)',
    description: 'Hours allowed (24–48) for celebrity to respond before auto-expiry.',
    defaultValueJson: '48',
  },
  {
    key: 'talent_response_ttl_hours',
    label: 'Legacy Response SLA (Hours)',
    description: 'Baseline acceptance SLA hours (1–168).',
    defaultValueJson: '24',
  },
  {
    key: 'default_currency',
    label: 'Default Platform Currency',
    description: '3-letter ISO currency code string (e.g. "INR").',
    defaultValueJson: '"INR"',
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
  const queryClient = useQueryClient();

  const { data: liveConfigs = [], isLoading } = useQuery({
    queryKey: ['admin-configs'],
    queryFn: listPlatformConfigs,
  });

  const [commissionInput, setCommissionInput] = useState('10');
  const [gstInput, setGstInput] = useState('18');
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(OTHER_CONFIG_KEYS.map((c) => [c.key, c.defaultValueJson])),
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  useEffect(() => {
    if (liveConfigs.length === 0) return;
    const byKey = new Map(liveConfigs.map((c) => [c.key, c.value]));
    const commVal = byKey.get('platform_commission_percent');
    if (commVal !== undefined) setCommissionInput(String(commVal));
    const gstVal = byKey.get('gst_percent_on_commission');
    if (gstVal !== undefined) setGstInput(String(gstVal));

    setDrafts((prev) => {
      const next = { ...prev };
      for (const spec of OTHER_CONFIG_KEYS) {
        if (byKey.has(spec.key)) {
          next[spec.key] = JSON.stringify(byKey.get(spec.key));
        }
      }
      return next;
    });
  }, [liveConfigs]);

  const saveRatesMutation = useMutation({
    mutationFn: async () => {
      const comm = Number(commissionInput);
      const gst = Number(gstInput);
      if (Number.isNaN(comm) || comm < 0 || comm > 50) {
        throw new Error('Platform Commission (%) must be a number between 0 and 50.');
      }
      if (Number.isNaN(gst) || gst < 0 || gst > 28) {
        throw new Error('GST on Commission (%) must be a number between 0 and 28.');
      }
      await updatePlatformConfig('platform_commission_percent', comm);
      await updatePlatformConfig('gst_percent_on_commission', gst);
    },
    onSuccess: () => {
      setParseError(null);
      setStatusMessage('Commission and GST updated. New bookings will use these rates.');
      void queryClient.invalidateQueries({ queryKey: ['admin-configs'] });
    },
    onError: (err: unknown) => {
      setStatusMessage(null);
      setParseError(
        err instanceof Error ? err.message : 'Unable to save commission and GST rates.',
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ key, rawJson }: { key: string; rawJson: string }) => {
      const parsedValue = JSON.parse(rawJson);
      return updatePlatformConfig(key, parsedValue);
    },
    onSuccess: (cfg) => {
      setParseError(null);
      setStatusMessage(
        `Updated '${cfg.key}' → ${JSON.stringify(cfg.value)} (auto-logged by PostgreSQL trigger).`,
      );
      void queryClient.invalidateQueries({ queryKey: ['admin-configs'] });
    },
    onError: (err: unknown) => {
      setStatusMessage(null);
      setParseError(err instanceof Error ? err.message : 'Failed to update configuration');
    },
  });

  const handleSaveOther = (key: string) => {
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
      title="Platform Policy & Fee Configuration"
      subtitle="Configure marketplace commission %, GST % on commission, response SLAs, and runtime system_configurations."
    >
      {statusMessage && (
        <div
          role="status"
          className="p-space-md rounded-[0.75rem] bg-primary-fixed/60 border border-primary/30 text-on-primary-fixed font-body-sm font-semibold"
        >
          {statusMessage}
        </div>
      )}
      {parseError && (
        <div
          role="alert"
          className="p-space-md rounded-[0.75rem] bg-error-container text-on-error-container font-body-sm font-semibold"
        >
          {parseError}
        </div>
      )}

      {/* Primary Commission & GST Form */}
      <GlassCard
        surface="1"
        specularRim
        className="rounded-[1rem] bg-surface-container-lowest/90 p-space-lg md:p-space-xl shadow-xl space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-label-caps text-label-caps text-secondary uppercase font-bold">
              Settlement Economics
            </span>
            <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
              Commission &amp; GST Rates
            </h2>
            <p className="font-body-sm text-xs text-on-surface-variant">
              Applied automatically when celebrities complete bookings (`Net Payout = Gross − Commission − GST on Commission`).
            </p>
          </div>
          {isLoading && (
            <span className="text-xs text-on-surface-variant">Loading live DB rates...</span>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setStatusMessage(null);
            setParseError(null);
            saveRatesMutation.mutate();
          }}
          className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end"
        >
          <div>
            <label
              htmlFor="commission-percent-input"
              className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1"
            >
              Platform Commission % (0–50%)
            </label>
            <input
              id="commission-percent-input"
              type="number"
              min={0}
              max={50}
              step="0.5"
              required
              value={commissionInput}
              onChange={(e) => setCommissionInput(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm font-bold text-primary"
            />
          </div>

          <div>
            <label
              htmlFor="gst-percent-input"
              className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1"
            >
              GST % on Commission (0–28%)
            </label>
            <input
              id="gst-percent-input"
              type="number"
              min={0}
              max={28}
              step="0.5"
              required
              value={gstInput}
              onChange={(e) => setGstInput(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm font-bold text-primary"
            />
          </div>

          <button
            type="submit"
            disabled={saveRatesMutation.isPending}
            className="py-3 px-6 rounded-full bg-primary hover:bg-primary-container text-white font-label-md text-label-md font-bold shadow-md disabled:opacity-60"
          >
            {saveRatesMutation.isPending ? 'Saving Rates...' : 'Save Commission & GST'}
          </button>
        </form>
      </GlassCard>

      {/* Remaining System Configuration Keys */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-space-lg">
        {OTHER_CONFIG_KEYS.map((cfg) => (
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
              onClick={() => handleSaveOther(cfg.key)}
              className="px-5 py-2.5 rounded-full bg-secondary hover:opacity-90 text-on-secondary font-label-md text-label-md font-bold shadow-sm transition-colors disabled:opacity-60"
            >
              Save {cfg.key}
            </button>
          </GlassCard>
        ))}
      </div>
    </AdminShell>
  );
}
