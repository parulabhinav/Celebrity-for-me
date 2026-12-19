import React, { Suspense } from 'react';
import { CelebrityShell } from '@/components/CelebrityShell';
import { LiveSessionView } from '@/components/LiveSessionView';
import { GlassCard } from '@cfm/ui/GlassCard';

export default async function CelebritySessionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <CelebrityShell
      title="Live Consultation Room"
      subtitle="Strict 2-Hour Rule Relay & Frosted Patron Feed"
    >
      <Suspense
        fallback={
          <GlassCard surface="1" className="p-space-xl text-center">
            Loading Live Consultation Room...
          </GlassCard>
        }
      >
        <LiveSessionView bookingId={id} />
      </Suspense>
    </CelebrityShell>
  );
}
