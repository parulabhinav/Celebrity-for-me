import React from 'react';
import Link from 'next/link';

export function Footer() {
  return (
    <footer className="w-full bg-surface-container-low/70 backdrop-blur-md shadow-[inset_0_1px_2px_0_rgba(255,255,255,0.8)]">
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-xl">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-space-xl mb-space-xl">
          {/* Column 1: Brand & Escrow Badges */}
          <div className="space-y-space-sm">
            <div className="flex items-center gap-space-sm">
              <div className="flex items-center justify-center w-8 h-8 rounded-full bg-surface-container-high">
                <span className="material-symbols-outlined text-secondary text-xl">stars</span>
              </div>
              <span className="font-headline-sm text-headline-sm font-bold text-primary">
                CelebrityForMe
              </span>
            </div>
            <p className="font-body-sm text-body-sm text-on-surface-variant leading-relaxed">
              India&apos;s foremost sovereign gateway for direct VIP celebrity appearances, private
              styling masterclasses, and executive patron engagements.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-space-xs">
              <span className="px-2.5 py-1 rounded-full bg-surface-container-high text-on-surface-variant font-label-caps text-label-caps">
                Bespoke Encrypted Escrow
              </span>
              <span className="px-2.5 py-1 rounded-full bg-surface-container-high text-secondary font-label-caps text-label-caps font-bold">
                Verified NDA
              </span>
            </div>
          </div>

          {/* Column 2: VIP Concierge Line */}
          <div className="space-y-space-sm">
            <span className="font-label-caps text-label-caps tracking-widest text-secondary uppercase font-bold block">
              VIP Concierge Line
            </span>
            <p className="font-headline-sm text-headline-sm text-primary font-semibold">
              +91 (022) 8800-ROYAL
            </p>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Dedicated Desk: Oberoi Chambers, Marine Drive, Mumbai, MH
            </p>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Inquiries: concierge@celebrityforme.com
            </p>
          </div>

          {/* Column 3: Haute Protocols */}
          <div className="space-y-space-sm">
            <span className="font-label-caps text-label-caps tracking-widest text-secondary uppercase font-bold block">
              Haute Protocols
            </span>
            <ul className="space-y-2">
              <li className="font-body-sm text-body-sm text-on-surface-variant hover:text-on-surface transition-colors">
                <Link href="/#nda-protocol">NDA &amp; Dignitary Escort Protocol</Link>
              </li>
              <li className="font-body-sm text-body-sm text-on-surface-variant hover:text-on-surface transition-colors">
                <Link href="/#event-rider">Bespoke Gifting &amp; Event Rider Guidelines</Link>
              </li>
              <li className="font-body-sm text-body-sm text-on-surface-variant hover:text-on-surface transition-colors">
                <Link href="/#retainers">Institutional Tier Retainers</Link>
              </li>
              <li className="font-body-sm text-body-sm text-on-surface-variant hover:text-on-surface transition-colors">
                <Link href="/#clearances">Sovereign Security Clearances</Link>
              </li>
            </ul>
          </div>

          {/* Column 4: Patron Privilege Trust */}
          <div className="space-y-space-sm">
            <span className="font-label-caps text-label-caps tracking-widest text-secondary uppercase font-bold block">
              Patron Privilege Trust
            </span>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              All bookings backed by sovereign grade escrow bank guarantees in Indian Rupees (₹ INR).
            </p>
            <div className="p-space-sm rounded-lg bg-surface-container-lowest/80 shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.9)]">
              <div className="flex items-center gap-2 text-primary">
                <span className="material-symbols-outlined text-[18px]">verified_user</span>
                <span className="font-label-md text-label-md font-semibold">
                  Direct Agency Mandate Guarantee
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Copyright Bar */}
        <div className="pt-space-md border-t border-outline-variant/30 flex flex-col md:flex-row items-center justify-between gap-space-sm text-center md:text-left">
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            © 2025 CelebrityForMe Private Limited. All Rights Reserved. Transactions exclusively
            settled in Indian Rupee (₹ INR).
          </p>
          <div className="flex items-center gap-space-md">
            <Link
              className="font-label-md text-label-md text-on-surface-variant hover:text-on-surface"
              href="/#privacy"
            >
              Privacy Charter
            </Link>
            <Link
              className="font-label-md text-label-md text-on-surface-variant hover:text-on-surface"
              href="/#terms"
            >
              Patron Terms
            </Link>
            <Link
              className="font-label-md text-label-md text-on-surface-variant hover:text-on-surface"
              href="/#compliance"
            >
              Security Compliance
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
