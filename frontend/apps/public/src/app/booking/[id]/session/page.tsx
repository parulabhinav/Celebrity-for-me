import React, { Suspense } from 'react';
import { ProtectedRoute } from '@cfm/api/ProtectedRoute';
import { LiveSessionView } from '@/components/session/LiveSessionView';
import { GlassCard } from '@cfm/ui/GlassCard';

export default async function LiveConsultationSessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <ProtectedRoute>
      <Suspense
        fallback={
          <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-xl">
            <GlassCard surface="1" className="p-space-xl rounded-[1rem] text-center">
              Loading Live Session Room...
            </GlassCard>
          </div>
        }
      >
        <LiveSessionView bookingId={id} />
      </Suspense>
    </ProtectedRoute>
  );
}
