import React from 'react';
import Link from 'next/link';
import { GlassCard } from '@cfm/ui/GlassCard';

const STEPS = [
  {
    num: '01',
    icon: 'travel_explore',
    title: 'Discover Verified Stars',
    body: 'Filter verified Indian cinema, music, sports, and creator icons by category and language.',
  },
  {
    num: '02',
    icon: 'edit_note',
    title: 'Submit Personalized Mandate',
    body: 'Choose your occasion, time slot, and personalized directives vetted by the talent desk.',
  },
  {
    num: '03',
    icon: 'lock_clock',
    title: '256-Bit Escrow Hold',
    body: 'Funds remain safely held in INR escrow. If talent declines or 24h SLA passes, you get a 100% refund.',
  },
  {
    num: '04',
    icon: 'video_camera_front',
    title: 'Unlock 2 Hours Before Session',
    body: 'Your private encrypted chat and Google Meet relay unlock automatically 2 hours prior to start time.',
  },
];

export default function HowItWorksPage() {
  return (
    <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-xl space-y-space-xl">
      <div className="text-center max-w-3xl mx-auto space-y-3">
        <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
          Concierge Governance
        </span>
        <h1 className="font-display-hero text-headline-lg md:text-display-hero text-primary font-bold">
          How CelebrityForMe Works
        </h1>
        <p className="font-body-lg text-body-lg text-on-surface-variant">
          A transparent, agency-cleared booking flow built to protect both patrons and public
          figures.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-space-lg">
        {STEPS.map((step) => (
          <GlassCard
            key={step.num}
            surface="1"
            specularRim
            className="p-space-xl rounded-[1rem] space-y-3 shadow-lg"
          >
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-full bg-primary text-on-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-2xl text-secondary-fixed">
                  {step.icon}
                </span>
              </div>
              <span className="font-headline-lg text-headline-lg font-bold text-secondary/35">
                {step.num}
              </span>
            </div>
            <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
              {step.title}
            </h2>
            <p className="font-body-md text-body-md text-on-surface-variant">{step.body}</p>
          </GlassCard>
        ))}
      </div>

      <div className="text-center">
        <Link
          href="/discover"
          className="inline-flex items-center gap-2 px-8 py-4 rounded-full bg-primary text-on-primary font-label-lg text-label-lg font-bold shadow-lg"
        >
          <span>Explore Verified Roster</span>
          <span className="material-symbols-outlined">arrow_forward</span>
        </Link>
      </div>
    </div>
  );
}
