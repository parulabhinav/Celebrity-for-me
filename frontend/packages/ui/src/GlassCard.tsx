import React from 'react';

export interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Surface level from DESIGN.md: '1' for standard card/pane, '2' for floating modals/drawers */
  surface?: '1' | '2' | 'champagne' | 'blush';
  /** Adds subtle specular diagonal rim highlight inside the container */
  specularRim?: boolean;
}

const SURFACE_CLASS_MAP: Record<NonNullable<GlassCardProps['surface']>, string> = {
  '1': 'glass-surface-1',
  '2': 'glass-surface-2',
  champagne: 'glass-frosted-champagne',
  blush: 'glass-frosted-blush',
};

export function GlassCard({
  surface = '1',
  specularRim = false,
  className = '',
  children,
  ...rest
}: GlassCardProps) {
  return (
    <div
      className={`relative rounded-xl overflow-hidden ${SURFACE_CLASS_MAP[surface]} ${className}`}
      {...rest}
    >
      {specularRim && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] bg-gradient-to-br from-white/90 via-transparent to-secondary-container/20"
        />
      )}
      {children}
    </div>
  );
}
