import React, { Suspense } from 'react';
import { ManagerShell } from '@/components/ManagerShell';
import { LiveSessionView } from '@/components/LiveSessionView';
import { GlassCard } from '@cfm/ui/GlassCard';

export default async function ManagerSessionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <ManagerShell
      title="Assigned Live Consultation Room"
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
    </ManagerShell>
  );
}
