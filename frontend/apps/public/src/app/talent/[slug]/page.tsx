import React from 'react';
import { TalentBookingView } from '@/components/talent/TalentBookingView';

export default async function TalentBookingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <TalentBookingView slug={slug} />;
}
