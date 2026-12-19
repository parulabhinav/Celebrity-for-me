'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export interface RoleTopbarNavItem {
  href: string;
  label: string;
  icon: string;
}

export interface RoleTopbarProps {
  brandLabel: string;
  brandSub: string;
  brandHref: string;
  navItems: ReadonlyArray<RoleTopbarNavItem>;
  accountHref: string;
  accountLabel: string;
  userEmail?: string;
  userName?: string | null;
  roleBadge: string;
  onLogout: () => Promise<void> | void;
}

export function RoleTopbar({
  brandLabel,
  brandSub,
  brandHref,
  navItems,
  accountHref,
  accountLabel,
  userEmail,
  userName,
  roleBadge,
  onLogout,
}: RoleTopbarProps) {
  const pathname = usePathname() ?? '/';
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  return (
    <header className="fixed top-0 w-full z-50 bg-surface-container-lowest/90 backdrop-blur-xl shadow-[0_1px_12px_rgba(201,150,50,0.08)] border-b border-outline-variant/20">
      <div className="h-20 max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop flex items-center justify-between gap-3">
        <Link href={brandHref} className="flex items-center gap-2.5 shrink-0">
          <div className="flex items-center justify-center w-9 h-9 rounded-full bg-primary text-on-primary shadow-sm">
            <span className="material-symbols-outlined text-[20px] text-secondary-fixed">
              stars
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-headline-sm text-base md:text-lg tracking-tight text-primary font-bold leading-tight">
              {brandLabel}
            </span>
            <span className="font-label-caps text-[10px] uppercase tracking-widest text-secondary font-bold">
              {brandSub}
            </span>
          </div>
        </Link>

        <nav className="hidden xl:flex items-center gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const active =
              item.href === '/dashboard'
                ? pathname === '/dashboard'
                : pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs transition-all whitespace-nowrap ${
                  active
                    ? 'bg-primary text-on-primary font-bold shadow-sm'
                    : 'text-on-surface-variant hover:text-primary hover:bg-surface-container-low font-semibold'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">{item.icon}</span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0" ref={menuRef}>
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="flex items-center gap-2 pl-2.5 pr-3 py-1.5 rounded-full bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 transition-colors"
            >
              <span className="w-7 h-7 rounded-full bg-primary text-on-primary flex items-center justify-center text-xs font-bold">
                {(userName?.[0] ?? userEmail?.[0] ?? 'P').toUpperCase()}
              </span>
              <span className="hidden md:flex flex-col text-left">
                <span className="text-xs font-bold text-on-surface leading-none">
                  {userName || userEmail?.split('@')[0] || 'Account'}
                </span>
                <span className="text-[10px] font-bold uppercase text-secondary tracking-wider mt-0.5">
                  {roleBadge}
                </span>
              </span>
              <span className="material-symbols-outlined text-[16px] text-on-surface-variant">
                {menuOpen ? 'expand_less' : 'expand_more'}
              </span>
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-xl glass-surface-2 bg-surface-container-lowest/95 shadow-xl border border-outline-variant/25 p-2 space-y-1 z-50">
                <div className="px-3 py-2 border-b border-outline-variant/20">
                  <p className="text-xs font-bold text-primary truncate">{userName || roleBadge}</p>
                  <p className="text-[11px] text-on-surface-variant truncate">{userEmail}</p>
                </div>

                <div className="xl:hidden max-h-56 overflow-y-auto space-y-0.5 py-1 border-b border-outline-variant/20">
                  {navItems.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-on-surface hover:bg-surface-container-low"
                    >
                      <span className="material-symbols-outlined text-[16px] text-secondary">
                        {item.icon}
                      </span>
                      <span>{item.label}</span>
                    </Link>
                  ))}
                </div>

                <Link
                  href={accountHref}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-on-surface hover:bg-surface-container-low"
                >
                  <span className="material-symbols-outlined text-[16px] text-primary">person</span>
                  <span>{accountLabel}</span>
                </Link>

                <button
                  type="button"
                  onClick={() => void onLogout()}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold text-error hover:bg-error-container/50 text-left"
                >
                  <span className="material-symbols-outlined text-[16px]">logout</span>
                  <span>Logout</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
