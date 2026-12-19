'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@cfm/api/AuthContext';
import { listMyBookings } from '@cfm/api/bookings';
import { isBookingLiveActive } from '@cfm/api/sessionWindow';
import { useWishlist } from '@cfm/api/wishlist';
import { getStoredPhone } from '@cfm/api/profilePrefs';
import { BrandLogo } from '@cfm/ui/ShellPrimitives';

const DEFAULT_AVATAR_URL =
  'https://lh3.googleusercontent.com/aida/AEtjO1X7PnoHo1gyFjNHiZl79-DzkFqpuuki4L2BLVGSTIQ7EeYvJVgqcUcOdb9UtdLR6_K4IYIaxQ-QQq4Uk_d40tIctAolxa3EDMvVXzgfU7hpAn6P5YPm_T3nOdwQYoklrVcUIAO1X2sg2THTh-iOBfRyx5WpJchVOVtTMNfdcw4GFCD9piKo1T52HLLx83cMhMiO8B4exJJMxVn9e6JI3dm-wvJYvdSlNr38RI7zbLta18Qj9sz2ViIi8dBgSW-0bX3p2sew6M5eYg';

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAuthenticated, logout } = useAuth();
  const { items: wishlistItems } = useWishlist();
  const [avatarError, setAvatarError] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [storedPhone, setStoredPhoneState] = useState('');
  const menuContainerRef = useRef<HTMLDivElement>(null);

  const { data: myBookings } = useQuery({
    queryKey: ['my-bookings'],
    queryFn: listMyBookings,
    enabled: isAuthenticated,
    staleTime: 30_000,
  });

  useEffect(() => {
    setStoredPhoneState(getStoredPhone(user?.id));
  }, [user?.id, pathname, profileMenuOpen]);

  useEffect(() => {
    setProfileMenuOpen(false);
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const activeLiveBookings = useMemo(() => {
    if (!isAuthenticated || !myBookings) return [];
    return myBookings.filter((b) => isBookingLiveActive(b));
  }, [isAuthenticated, myBookings]);

  const activeSessionTarget = activeLiveBookings[0]?.id;
  const bookingCount = isAuthenticated ? (myBookings?.length ?? 0) : 0;

  const isDiscoveryActive = pathname === '/discover' || pathname?.startsWith('/talent');
  const isHowItWorksActive = pathname === '/how-it-works';
  const isWishlistActive = pathname === '/wishlist';
  const isMyBookingsActive =
    pathname === '/my-bookings' ||
    (pathname?.startsWith('/booking/') && !pathname?.includes('/session'));
  const isLiveSessionActive = pathname?.includes('/session');

  const navLinks = [
    {
      label: 'Discover Stars',
      href: '/discover',
      active: isDiscoveryActive,
      hasLiveDot: false,
    },
    {
      label: 'How It Works',
      href: '/how-it-works',
      active: isHowItWorksActive,
      hasLiveDot: false,
    },
    {
      label: wishlistItems.length > 0 ? `Wishlist (${wishlistItems.length})` : 'Wishlist',
      href: '/wishlist',
      active: isWishlistActive,
      hasLiveDot: false,
    },
    {
      label: isAuthenticated ? `My Bookings (${bookingCount})` : 'My Bookings',
      href: '/my-bookings',
      active: isMyBookingsActive,
      hasLiveDot: false,
    },
    ...(activeLiveBookings.length > 0 && activeSessionTarget
      ? [
          {
            label: `Live Sessions (${activeLiveBookings.length} Active)`,
            href: `/booking/${activeSessionTarget}/session`,
            active: isLiveSessionActive,
            hasLiveDot: true,
          },
        ]
      : [
          {
            label: 'Live Sessions',
            href: '/my-bookings?tab=active',
            active: isLiveSessionActive,
            hasLiveDot: false,
          },
        ]),
  ];

  const handleLogout = async () => {
    setProfileMenuOpen(false);
    await logout();
    router.push('/');
  };

  return (
    <header className="fixed top-0 w-full z-50 bg-surface-container-lowest/80 backdrop-blur-xl shadow-[0_1px_12px_rgba(201,150,50,0.06)]">
      <div className="h-20 max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop flex items-center justify-between gap-space-md">
        <BrandLogo href="/" title="CelebrityForMe" subtitle="Haute Concierge" />

        {/* Desktop Nav */}
        <nav className="hidden xl:flex items-center gap-space-lg">
          {navLinks.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              aria-current={item.active ? 'page' : undefined}
              className={`transition-colors py-2 ${item.hasLiveDot ? 'flex items-center gap-1.5 ' : ''}${
                item.active
                  ? 'font-label-md text-label-md text-primary font-bold border-b-2 border-secondary'
                  : 'font-label-md text-label-md text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {item.hasLiveDot && (
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-secondary-container opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-secondary" />
                </span>
              )}
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-space-sm lg:gap-space-md">
          <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.8)]">
            <span className="font-label-caps text-label-caps text-secondary font-bold">
              CURRENCY
            </span>
            <span className="font-label-md text-label-md text-primary font-bold">₹ INR</span>
          </div>

          <Link
            href="/my-bookings?tab=pending"
            aria-label="Notifications"
            className="relative p-2 rounded-full bg-surface-container-low text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
          >
            <span className="material-symbols-outlined text-[20px]">notifications</span>
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-error ring-2 ring-surface-container-lowest" />
          </Link>

          <div ref={menuContainerRef} className="relative pl-1">
            <button
              type="button"
              aria-expanded={profileMenuOpen}
              aria-haspopup="menu"
              onClick={() => setProfileMenuOpen((prev) => !prev)}
              className="flex items-center gap-2 group rounded-full pr-2 py-1 hover:bg-surface-container-low/80 transition-colors"
            >
              <div className="relative">
                {!avatarError ? (
                  <img
                    alt="Profile"
                    className="w-8 h-8 rounded-full object-cover ring-2 ring-secondary-container"
                    src={DEFAULT_AVATAR_URL}
                    onError={() => setAvatarError(true)}
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-label-md text-xs font-bold ring-2 ring-secondary-container">
                    {user?.name ? user.name.slice(0, 2).toUpperCase() : 'PV'}
                  </div>
                )}
                <span className="absolute -bottom-1 -right-1 flex items-center justify-center w-4 h-4 rounded-full bg-primary text-on-primary text-[10px]">
                  <span className="material-symbols-outlined text-[10px]">verified</span>
                </span>
              </div>
              <div className="hidden md:flex flex-col text-left">
                <span className="font-label-md text-label-md text-on-surface leading-tight font-semibold group-hover:text-primary transition-colors">
                  {user?.name || (isAuthenticated ? user?.email : 'Guest Patron')}
                </span>
                <span className="font-label-caps text-label-caps text-secondary font-bold uppercase">
                  {isAuthenticated ? 'Imperial Club' : 'Sign In / Join'}
                </span>
              </div>
              <span className="material-symbols-outlined text-[18px] text-on-surface-variant">
                {profileMenuOpen ? 'expand_less' : 'expand_more'}
              </span>
            </button>

            {profileMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-72 rounded-[1rem] glass-surface-2 p-3 shadow-2xl z-50 space-y-2"
              >
                {isAuthenticated && user ? (
                  <>
                    <div className="p-3 rounded-[0.75rem] bg-surface-container-low/80 space-y-1">
                      <span className="font-label-md text-label-md font-bold text-primary truncate block">
                        {user.name || 'Patron VIP'}
                      </span>
                      <p className="font-body-sm text-xs text-on-surface-variant truncate">
                        {user.email}
                      </p>
                      {storedPhone && (
                        <p className="font-body-sm text-xs text-secondary font-semibold">
                          {storedPhone}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col gap-0.5">
                      <Link
                        role="menuitem"
                        href="/profile/settings"
                        className="flex items-center gap-2.5 px-3 py-2 rounded-[0.5rem] hover:bg-surface-container text-on-surface font-label-md text-label-md transition-colors"
                      >
                        <span className="material-symbols-outlined text-[18px] text-secondary">
                          manage_accounts
                        </span>
                        <span>Profile Settings</span>
                      </Link>

                      <Link
                        role="menuitem"
                        href="/wishlist"
                        className="flex items-center justify-between px-3 py-2 rounded-[0.5rem] hover:bg-surface-container text-on-surface font-label-md text-label-md transition-colors"
                      >
                        <span className="flex items-center gap-2.5">
                          <span className="material-symbols-outlined text-[18px] text-secondary">
                            favorite
                          </span>
                          <span>Wishlist</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-caps text-[10px] font-bold">
                          {wishlistItems.length}
                        </span>
                      </Link>

                      <Link
                        role="menuitem"
                        href="/my-bookings"
                        className="flex items-center justify-between px-3 py-2 rounded-[0.5rem] hover:bg-surface-container text-on-surface font-label-md text-label-md transition-colors"
                      >
                        <span className="flex items-center gap-2.5">
                          <span className="material-symbols-outlined text-[18px] text-primary">
                            event_note
                          </span>
                          <span>My Bookings</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-surface-container-high font-label-caps text-[10px] font-bold">
                          {bookingCount}
                        </span>
                      </Link>

                      <Link
                        role="menuitem"
                        href="/my-bookings?tab=pending"
                        className="flex items-center gap-2.5 px-3 py-2 rounded-[0.5rem] hover:bg-surface-container text-on-surface font-label-md text-label-md transition-colors"
                      >
                        <span className="material-symbols-outlined text-[18px] text-secondary">
                          hourglass_top
                        </span>
                        <span>Pending Bookings</span>
                      </Link>
                    </div>

                    <div className="pt-2 border-t border-outline-variant/25">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void handleLogout()}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[0.5rem] hover:bg-error-container/60 text-error font-label-md text-label-md font-semibold transition-colors"
                      >
                        <span className="material-symbols-outlined text-[18px]">logout</span>
                        <span>Logout</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col gap-1">
                    <div className="px-3 py-2">
                      <span className="font-label-caps text-label-caps uppercase text-secondary font-bold block">
                        Imperial Concierge
                      </span>
                      <span className="font-body-sm text-xs text-on-surface-variant">
                        Sign in to manage bookings, wishlist &amp; live sessions.
                      </span>
                    </div>
                    <Link
                      role="menuitem"
                      href="/login"
                      className="px-3 py-2.5 rounded-full bg-primary text-on-primary text-center font-label-md text-label-md font-bold"
                    >
                      Sign In
                    </Link>
                    <Link
                      role="menuitem"
                      href="/register"
                      className="px-3 py-2 rounded-full bg-surface-container text-primary text-center font-label-md text-label-md font-semibold"
                    >
                      Register (Private Beta)
                    </Link>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            aria-label="Toggle navigation menu"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="xl:hidden p-2 rounded-full bg-surface-container-low text-on-surface-variant hover:text-on-surface"
          >
            <span className="material-symbols-outlined text-[20px]">
              {mobileMenuOpen ? 'close' : 'menu'}
            </span>
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="xl:hidden bg-surface-container-lowest/95 backdrop-blur-xl border-t border-outline-variant/20 px-margin md:px-margin-tablet py-space-md flex flex-col gap-2">
          {navLinks.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              onClick={() => setMobileMenuOpen(false)}
              className={`px-3 py-2 rounded-md font-label-md text-label-md flex items-center gap-2 ${
                item.active
                  ? 'bg-primary-fixed/40 text-primary font-bold'
                  : 'text-on-surface-variant hover:bg-surface-container-low'
              }`}
            >
              {item.hasLiveDot && <span className="w-2 h-2 rounded-full bg-secondary" />}
              <span>{item.label}</span>
            </Link>
          ))}
        </div>
      )}
    </header>
  );
}
