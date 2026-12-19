import React from 'react';

export interface BadgeProps {
  tone?: 'primary' | 'gold' | 'neutral' | 'error';
  children: React.ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<NonNullable<BadgeProps['tone']>, string> = {
  primary: 'bg-primary-fixed text-on-primary-fixed',
  gold: 'bg-secondary-fixed text-on-secondary-fixed',
  neutral: 'bg-surface-container-high text-on-surface-variant',
  error: 'bg-error-container text-on-error-container',
};

export function Badge({ tone = 'neutral', children, className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label-caps text-[10px] uppercase tracking-wider font-bold ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
