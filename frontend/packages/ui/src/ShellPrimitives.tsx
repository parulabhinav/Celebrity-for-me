import React from 'react';
import Link from 'next/link';

export function BrandLogo({
  href = '/',
  title = 'CelebrityForMe',
  subtitle = 'Haute Concierge',
}: {
  href?: string;
  title?: string;
  subtitle?: string;
}) {
  return (
    <Link href={href} className="flex items-center gap-space-sm shrink-0">
      <div className="relative flex items-center justify-center w-10 h-10 rounded-full bg-surface-container-low shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.9)]">
        <span className="material-symbols-outlined text-secondary text-2xl">stars</span>
      </div>
      <div className="flex flex-col">
        <span className="font-headline-sm text-headline-sm tracking-tight text-primary font-bold leading-tight">
          {title}
        </span>
        <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
          {subtitle}
        </span>
      </div>
    </Link>
  );
}

export function MinimalPortalHeader({
  title,
  subtitle,
  href = '/login',
}: {
  title: string;
  subtitle: string;
  href?: string;
}) {
  return (
    <header className="fixed top-0 w-full z-50 bg-surface-container-lowest/85 backdrop-blur-xl border-b border-outline-variant/20">
      <div className="h-20 max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop flex items-center justify-between">
        <BrandLogo href={href} title={title} subtitle={subtitle} />
        <span className="px-3 py-1 rounded-full bg-surface-container-low text-secondary font-label-caps text-[10px] uppercase font-bold">
          Isolated Workspace
        </span>
      </div>
    </header>
  );
}

export function MinimalPortalFooter({ label }: { label: string }) {
  return (
    <footer className="w-full py-6 border-t border-outline-variant/20 bg-surface-container-low/50 text-center">
      <p className="font-body-sm text-xs text-on-surface-variant">
        {label} • Golden Hour Luminescence Concierge Platform
      </p>
    </footer>
  );
}
