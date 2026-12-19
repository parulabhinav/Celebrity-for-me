'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { GlassCard } from '@cfm/ui/GlassCard';
import { useAuth } from '@cfm/api/AuthContext';
import { ApiClientError } from '@cfm/api/apiClient';
import { getBookingById } from '@cfm/api/bookings';
import {
  evaluateSessionWindow,
  getBookingScheduledAt,
  type SessionWindowEvaluation,
} from '@cfm/api/sessionWindow';
import { formatInr } from '@cfm/api/mockTalents';

interface ChatMessage {
  id: string;
  sender: 'patron' | 'star' | 'system';
  author: string;
  timestamp: string;
  text: string;
  badgeText?: string;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const STAR_AVATAR_URL =
  'https://lh3.googleusercontent.com/aida-public/AB6AXuAGlJVxwFuUtn9sLWb_hThNkRcHZ4OwJjBKvjy5YhsIDzFGtscX5S-lafRrFtRyk3K2Xa01MrMN-2OBTmwq73nonIxgqAgbkpHUcdDXSN8tx2ZOd4txTqI1sXP-XAEYsM63ZXZZEQ2wCaTMfTwMc7QQeRdMlzixfALuikaJpQMkxkPNZRckyVlch6Htyb-cn0jVmNo30Ppkr0LnVKSfyTMI_xEgnoYxPreX5T0DapO2CvSP30Rclv784g';

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'msg-1',
    sender: 'patron',
    author: 'Srinivas & Arvind',
    timestamp: '6:30 PM',
    text: 'Namaskaram Mahesh garu! My father Srinivas is your biggest fan since Murari. He is celebrating his 60th birthday today, and our entire family is thrilled and honored to speak with you!',
  },
  {
    id: 'msg-2',
    sender: 'star',
    author: 'Mahesh Babu',
    timestamp: '6:31 PM',
    text: 'Namaskaram Srinivas garu! Wishing you a very Happy 60th Birthday! May God bless you with abundant health, long life, and continuous happiness. It is an absolute pleasure connecting with you and your wonderful family today!',
    badgeText: 'Warm personal wishes from GMB team',
  },
];

const WAVEFORM_BARS = [
  { height: 'h-3', active: true },
  { height: 'h-5', active: true, pulse: true },
  { height: 'h-4', active: true },
  { height: 'h-6', active: false },
  { height: 'h-3', active: true },
  { height: 'h-5', active: true },
  { height: 'h-2', active: false },
  { height: 'h-6', active: true },
  { height: 'h-4', active: true },
  { height: 'h-5', active: false },
  { height: 'h-3', active: true },
  { height: 'h-2', active: true },
  { height: 'h-5', active: false },
  { height: 'h-4', active: true },
  { height: 'h-6', active: true },
  { height: 'h-3', active: false },
  { height: 'h-4', active: true },
  { height: 'h-2', active: true },
];

export function LiveSessionView({ bookingId }: { bookingId: string }) {
  const { isAuthenticated } = useAuth();
  const searchParams = useSearchParams();
  const previewWindowParam = searchParams.get('previewWindow');
  const isUuidBooking = UUID_REGEX.test(bookingId);

  const {
    data: liveBooking,
    isLoading: bookingLoading,
    isError: bookingIsError,
    error: bookingError,
  } = useQuery({
    queryKey: ['session-booking', bookingId],
    queryFn: () => getBookingById(bookingId),
    enabled: isUuidBooking && isAuthenticated,
    retry: false,
  });

  // Evaluate 2-hour rule cleanly
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(tick);
  }, []);

  const windowEval: SessionWindowEvaluation = useMemo(() => {
    // Allow explicit QA preview modes (?previewWindow=locked_10h | unlocked | completed)
    if (previewWindowParam === 'locked_10h') {
      const scheduledAt = new Date(nowMs + 10 * 60 * 60 * 1000);
      return evaluateSessionWindow(
        { bookingStatus: 'accepted', scheduledAt },
        nowMs,
      );
    }
    if (previewWindowParam === 'completed') {
      const scheduledAt = new Date(nowMs - 2 * 60 * 60 * 1000);
      return evaluateSessionWindow(
        { bookingStatus: 'completed', scheduledAt, completedAt: scheduledAt.toISOString() },
        nowMs,
      );
    }
    if (previewWindowParam === 'unlocked') {
      const scheduledAt = new Date(nowMs + 45 * 60 * 1000);
      return evaluateSessionWindow(
        { bookingStatus: 'accepted', scheduledAt },
        nowMs,
      );
    }

    if (liveBooking) {
      return evaluateSessionWindow(
        {
          bookingStatus: liveBooking.bookingStatus,
          scheduledAt: getBookingScheduledAt(liveBooking),
          completedAt: liveBooking.completedAt,
        },
        nowMs,
      );
    }

    // Showcase fallback for non-UUID demo URL (/booking/cf-8812-mbabu/session)
    const demoScheduledAt = new Date(nowMs + 45 * 60 * 1000);
    return evaluateSessionWindow(
      { bookingStatus: 'accepted', scheduledAt: demoScheduledAt },
      nowMs,
    );
  }, [liveBooking, nowMs, previewWindowParam]);

  // 08:34 remaining (514 seconds) matching 85% progress bar when unlocked
  const [secondsLeft, setSecondsLeft] = useState<number>(8 * 60 + 34);
  const [isAudioPlaying, setIsAudioPlaying] = useState<boolean>(false);
  const [vaultOpen, setVaultOpen] = useState<boolean>(true);
  const [copiedMeet, setCopiedMeet] = useState<boolean>(false);
  const [conciergePinged, setConciergePinged] = useState<boolean>(false);
  const [replayRequested, setReplayRequested] = useState<boolean>(false);
  const [starAvatarFailed, setStarAvatarFailed] = useState<boolean>(false);
  const [draft, setDraft] = useState<string>('');
  const [extraMessages, setExtraMessages] = useState<ChatMessage[]>([]);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  const isSessionUnlocked = windowEval.phase === 'unlocked';
  const isSessionFrozen = !isSessionUnlocked || secondsLeft <= 0;

  useEffect(() => {
    if (!isSessionUnlocked || secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isSessionUnlocked, secondsLeft]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const progressPercent = Math.max(0, Math.min(100, Math.round((secondsLeft / 600) * 100)));

  // 13.8: Loading / 403 Ownership Guard for real UUID bookings
  if (isUuidBooking && bookingLoading) {
    return (
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl flex justify-center">
        <GlassCard surface="1" className="px-space-xl py-space-lg flex items-center gap-3">
          <span className="w-2.5 h-2.5 rounded-full bg-secondary animate-ping" />
          <span className="font-label-md text-label-md text-primary">
            Verifying session ownership &amp; 2-hour consultation window...
          </span>
        </GlassCard>
      </div>
    );
  }

  if (isUuidBooking && bookingIsError) {
    const status = bookingError instanceof ApiClientError ? bookingError.status : 500;
    const isAccessDenied = status === 403 || status === 404;
    return (
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl">
        <GlassCard
          surface="2"
          className="p-space-xl max-w-lg mx-auto text-center space-y-4 rounded-[1rem]"
        >
          <div className="w-16 h-16 rounded-full bg-error-container text-error flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-3xl">gpp_bad</span>
          </div>
          <span className="font-label-caps text-label-caps uppercase text-error font-bold block">
            HTTP {status} • Session Access Restricted
          </span>
          <h1 className="font-headline-md text-headline-md text-primary font-bold">
            {isAccessDenied
              ? "You don't have access to this session."
              : 'Unable to Load Session'}
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            {isAccessDenied
              ? 'Only the booking owner, the assigned celebrity, or an authorized concierge admin may enter this consultation room.'
              : bookingError instanceof Error
                ? bookingError.message
                : 'Unable to retrieve booking details.'}
          </p>
          <Link
            href="/my-bookings"
            className="inline-flex px-6 py-3 rounded-full bg-primary text-on-primary font-label-md text-label-md font-bold"
          >
            Back to My Bookings
          </Link>
        </GlassCard>
      </div>
    );
  }

  // 13.3: 2-Hour Rule — Locked State (earlier than 2 hours before scheduled time)
  if (windowEval.phase === 'locked') {
    const formattedTime = windowEval.scheduledAt.toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    return (
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl">
        <GlassCard
          surface="2"
          specularRim
          className="p-space-xl md:p-space-2xl max-w-2xl mx-auto text-center space-y-space-md rounded-[1.5rem] shadow-2xl"
        >
          <div className="w-16 h-16 rounded-full bg-secondary-fixed/70 text-secondary flex items-center justify-center mx-auto shadow-sm">
            <span className="material-symbols-outlined text-3xl">lock_clock</span>
          </div>
          <span className="px-3 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-caps text-label-caps uppercase font-bold inline-block">
            2-Hour Consultation Gate • Locked
          </span>
          <h1 className="font-headline-lg text-headline-lg-mobile md:text-headline-lg text-primary font-bold">
            Live Session Unlocks 2 Hours Before Start
          </h1>
          <p className="font-body-lg text-body-lg text-on-surface-variant leading-relaxed">
            This live session will unlock 2 hours before your scheduled time. Your session is at{' '}
            <strong className="text-primary">{formattedTime}</strong> (in{' '}
            <strong className="text-secondary">{windowEval.countdownText}</strong>).
          </p>

          <div className="p-space-md rounded-[1rem] bg-surface-container-low/80 text-left space-y-1">
            <div className="flex items-center justify-between font-body-sm text-body-sm">
              <span className="text-on-surface-variant">Current Booking Status</span>
              <span className="font-bold text-primary">
                {liveBooking?.bookingStatus ?? 'accepted'}
              </span>
            </div>
            <div className="flex items-center justify-between font-body-sm text-body-sm">
              <span className="text-on-surface-variant">Chat Unlock Countdown</span>
              <span className="font-bold text-secondary">
                {windowEval.unlockCountdownText} remaining
              </span>
            </div>
            <p className="font-body-sm text-xs text-on-surface-variant pt-1">
              {windowEval.reason} Chat input remains disabled until the 2-hour window opens.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href={isUuidBooking ? `/booking/${bookingId}` : '/my-bookings'}
              className="px-6 py-3 rounded-full bg-primary text-on-primary font-label-md text-label-md font-bold"
            >
              View Booking Status
            </Link>
            <Link
              href="/my-bookings"
              className="px-6 py-3 rounded-full bg-surface-container text-on-surface font-label-md text-label-md font-semibold"
            >
              My Bookings
            </Link>
          </div>
        </GlassCard>
      </div>
    );
  }

  // 13.3: Completed State (session window has passed)
  if (windowEval.phase === 'completed') {
    return (
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl">
        <GlassCard
          surface="2"
          specularRim
          className="p-space-xl md:p-space-2xl max-w-2xl mx-auto text-center space-y-space-md rounded-[1.5rem] shadow-2xl"
        >
          <div className="w-16 h-16 rounded-full bg-primary-fixed text-primary flex items-center justify-center mx-auto shadow-sm">
            <span className="material-symbols-outlined text-3xl">task_alt</span>
          </div>
          <span className="px-3 py-1 rounded-full bg-primary-fixed text-on-primary-fixed-variant font-label-caps text-label-caps uppercase font-bold inline-block">
            Session Concluded • Archived
          </span>
          <h1 className="font-headline-lg text-headline-lg-mobile md:text-headline-lg text-primary font-bold">
            Live Consultation Completed
          </h1>
          <p className="font-body-lg text-body-lg text-on-surface-variant leading-relaxed">
            {windowEval.reason} Chat input is frozen and your archival deliverables are stored in
            your patron vault.
          </p>

          {replayRequested && (
            <div className="p-space-sm rounded-[0.75rem] bg-primary-fixed/40 text-on-primary-fixed font-body-sm font-semibold">
              Replay &amp; transcript request dispatched to Oberoi VIP Concierge Desk.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setReplayRequested(true)}
              className="px-6 py-3 rounded-full bg-primary hover:bg-primary-container text-on-primary font-label-md text-label-md font-bold shadow-md"
            >
              Request Replay / File Dispute
            </button>
            <Link
              href={isUuidBooking ? `/booking/${bookingId}` : '/my-bookings'}
              className="px-6 py-3 rounded-full bg-surface-container text-on-surface font-label-md text-label-md font-semibold"
            >
              View Booking Ledger
            </Link>
          </div>
        </GlassCard>
      </div>
    );
  }

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isSessionFrozen) return;

    setExtraMessages((prev) => [
      ...prev,
      {
        id: `msg-${Date.now()}`,
        sender: 'patron',
        author: 'Srinivas & Arvind',
        timestamp: 'Just now',
        text: trimmed,
      },
    ]);
    setDraft('');
    window.requestAnimationFrame(() => {
      if (chatContainerRef.current) {
        chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
      }
    });
  };

  const handleCopyMeet = () => {
    navigator.clipboard?.writeText('https://meet.google.com/mb-star-2025');
    setCopiedMeet(true);
    window.setTimeout(() => setCopiedMeet(false), 2000);
  };

  const handleRepostMeet = () => {
    if (isSessionFrozen) return;
    setExtraMessages((prev) => [
      ...prev,
      {
        id: `relay-${Date.now()}`,
        sender: 'system',
        author: 'Concierge Relay',
        timestamp: 'Just now',
        text: `Private Google Meet Relay link re-shared for session ${bookingId}: meet.google.com/mb-star-2025`,
      },
    ]);
  };

  return (
    <div className="flex flex-col w-full">
      <div className="max-w-[1360px] mx-auto w-full px-margin md:px-margin-tablet lg:px-margin-desktop py-space-md">
        {/* Top Telemetry & Session Header HUD */}
        <GlassCard
          surface="1"
          className="w-full mb-space-md rounded-[1rem] bg-surface-container-lowest/80 p-space-md lg:p-space-lg shadow-[0_12px_36px_-6px_rgba(201,150,50,0.12),0_2px_8px_-1px_rgba(26,27,31,0.03)] ring-1 ring-white/90"
        >
          <div className="absolute -right-24 -top-24 w-80 h-80 rounded-full bg-secondary-fixed/30 blur-3xl pointer-events-none" />
          <div className="absolute -left-20 -bottom-20 w-64 h-64 rounded-full bg-tertiary-fixed/30 blur-2xl pointer-events-none" />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-space-md">
            {/* Left: Status, Star and Patron */}
            <div className="flex flex-wrap items-center gap-space-md">
              <div className="relative flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container-high/90 shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.9)]">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-secondary opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-secondary" />
                </span>
                <span className="font-label-caps text-label-caps uppercase tracking-wider text-secondary font-bold">
                  10-Minute Chat Session • Live Sync
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Star Tag */}
                <div className="inline-flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-surface-container-lowest shadow-sm">
                  <div className="relative w-8 h-8 rounded-full overflow-hidden ring-2 ring-secondary-container bg-primary-container flex items-center justify-center text-white text-xs font-bold">
                    {!starAvatarFailed ? (
                      <img
                        alt="Mahesh Babu"
                        className="w-full h-full object-cover"
                        src={STAR_AVATAR_URL}
                        onError={() => setStarAvatarFailed(true)}
                      />
                    ) : (
                      <span>MB</span>
                    )}
                    <span className="absolute -bottom-0.5 -right-0.5 bg-primary text-on-primary rounded-full p-0.5">
                      <span className="material-symbols-outlined material-symbols-filled text-[10px] block">
                        verified
                      </span>
                    </span>
                  </div>
                  <span className="font-label-md text-label-md text-on-surface font-semibold">
                    Mahesh Babu
                  </span>
                  <span className="font-label-caps text-label-caps bg-secondary-fixed text-on-secondary-fixed px-1.5 py-0.5 rounded-sm">
                    Star
                  </span>
                </div>

                <span className="material-symbols-outlined text-secondary text-base">
                  sync_alt
                </span>

                {/* Patron Tag */}
                <div className="inline-flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-surface-container-lowest shadow-sm">
                  <div className="w-8 h-8 rounded-full overflow-hidden bg-primary-container text-on-primary flex items-center justify-center font-headline-sm text-sm font-bold">
                    SF
                  </div>
                  <span className="font-label-md text-label-md text-on-surface font-semibold">
                    Srinivas &amp; Arvind
                  </span>
                  <span className="font-label-caps text-label-caps bg-primary-fixed text-on-primary-fixed-variant px-1.5 py-0.5 rounded-sm">
                    Patron VIP
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Countdown, 85% Progress Bar, and Slot Timer */}
            <div className="flex items-center gap-space-md self-start lg:self-auto">
              <div className="flex flex-col gap-1.5 px-4 py-2 rounded-[0.75rem] bg-surface-container shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.9)]">
                <div className="flex items-center gap-3">
                  <span className="material-symbols-outlined text-secondary text-2xl animate-pulse">
                    timer
                  </span>
                  <div className="flex flex-col">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-headline-md text-headline-md font-bold text-primary tracking-tight tabular-nums">
                        {mins}:{secs}
                      </span>
                      <span className="font-label-caps text-label-caps text-secondary font-bold uppercase">
                        Remaining
                      </span>
                    </div>
                    <span className="font-body-sm text-[11px] text-on-surface-variant">
                      Slot: 6:30 PM – 6:40 PM IST
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1.5 bg-surface-container-highest rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-secondary to-primary rounded-full transition-all duration-1000"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                  <span className="font-label-caps text-[10px] text-secondary font-bold tabular-nums">
                    {progressPercent}%
                  </span>
                </div>
              </div>

              <div className="hidden sm:flex flex-col items-end text-right">
                <span className="inline-flex items-center gap-1 font-label-caps text-label-caps text-secondary font-bold tracking-wider uppercase">
                  <span className="material-symbols-outlined text-[13px]">lock_clock</span>
                  Auto-Freeze Protection
                </span>
                <span className="font-body-sm text-[11px] text-on-surface-variant max-w-[210px] leading-tight">
                  Session chat input freezes precisely at 00:00:00
                </span>
              </div>
            </div>
          </div>
        </GlassCard>

        {/* Main Live Session Workspace Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          {/* Center & Left: Chat Stream Area (8 cols) */}
          <GlassCard
            surface="1"
            className="lg:col-span-8 flex flex-col rounded-[1.5rem] bg-surface-container-lowest/75 shadow-[0_16px_40px_-8px_rgba(201,150,50,0.1),0_2px_12px_-2px_rgba(26,27,31,0.04)] ring-1 ring-white/95 min-h-[720px]"
          >
            {/* Live Chat Subheader */}
            <div className="px-space-md lg:px-space-lg py-3.5 bg-surface-container-low/70 backdrop-blur-md flex flex-wrap items-center justify-between gap-2 shadow-sm">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined material-symbols-filled text-secondary text-lg">
                  forum
                </span>
                <span className="font-label-md text-label-md font-bold text-on-surface">
                  Private Dialogue Feed
                </span>
                <span className="px-2 py-0.5 rounded-full bg-secondary-fixed/60 text-on-secondary-fixed font-label-caps text-label-caps font-semibold">
                  Real-Time Encrypted
                </span>
              </div>
              <div className="flex items-center gap-space-xs text-on-surface-variant font-body-sm text-xs">
                <span className="w-2 h-2 rounded-full bg-primary-container" />
                <span>
                  {liveBooking
                    ? `${liveBooking.bookingReference} • ${liveBooking.bookingStatus} (${formatInr(Math.round(liveBooking.totalAmountMinor / 100))} ${liveBooking.currency})`
                    : 'Escrow Protected Session (₹ INR Mandate)'}
                </span>
              </div>
            </div>

            {/* Chat Stream Body */}
            <div
              ref={chatContainerRef}
              className="flex-1 p-space-md lg:p-space-lg space-y-space-md overflow-y-auto max-h-[580px] bg-gradient-to-b from-surface-container-lowest/30 via-surface/40 to-surface-container-lowest/60"
            >
              {liveBooking?.messages && liveBooking.messages.length > 0 ? (
                liveBooking.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col space-y-1 ${
                      msg.sender === 'patron' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div className="flex items-center gap-2 mx-2">
                      <span className="font-label-caps text-label-caps text-secondary font-bold">
                        {msg.author}
                      </span>
                      <span className="font-body-sm text-[11px] text-on-surface-variant">
                        {msg.timestamp}
                      </span>
                    </div>
                    <div className="max-w-[85%] sm:max-w-[75%] rounded-[1rem] p-4 bg-surface-container-lowest shadow-sm ring-1 ring-white/90 text-on-surface">
                      <p className="font-body-md text-body-md leading-relaxed">{msg.text}</p>
                    </div>
                  </div>
                ))
              ) : (
                <>
                  {/* System Alert */}
                  <div className="flex justify-center my-2">
                    <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-surface-container-high/80 text-on-surface-variant text-center shadow-sm">
                      <span className="material-symbols-outlined text-secondary text-[16px]">
                        verified
                      </span>
                      <span className="font-label-caps text-label-caps uppercase text-secondary font-bold">
                        6:30 PM IST:
                      </span>
                      <span className="font-body-sm text-xs text-on-surface">
                        Session commenced. 10-Minute live timer running.
                      </span>
                    </div>
                  </div>

                  {/* Patron Message */}
                  <div className="flex flex-col items-end space-y-1">
                    <div className="flex items-center gap-2 mr-2">
                      <span className="font-label-caps text-label-caps text-on-surface-variant">
                        {INITIAL_MESSAGES[0].author}
                      </span>
                      <span className="font-body-sm text-[11px] text-on-surface-variant">
                        {INITIAL_MESSAGES[0].timestamp}
                      </span>
                    </div>
                    <div className="max-w-[85%] sm:max-w-[75%] rounded-[1rem] rounded-tr-sm p-4 bg-surface-container-lowest shadow-[0_4px_16px_rgba(26,27,31,0.04)] ring-1 ring-white/90 text-on-surface">
                      <p className="font-body-md text-body-md leading-relaxed">
                        Namaskaram Mahesh garu! My father Srinivas is your biggest fan since{' '}
                        <em className="font-semibold text-primary">Murari</em>. He is celebrating
                        his 60th birthday today, and our entire family is thrilled and honored to
                        speak with you!
                      </p>
                    </div>
                  </div>

                  {/* Star Response */}
                  <div className="flex flex-col items-start space-y-1">
                    <div className="flex items-center gap-2 ml-2">
                      <div className="flex items-center gap-1 font-label-caps text-label-caps text-secondary font-bold">
                        <span className="material-symbols-outlined material-symbols-filled text-[13px] text-secondary">
                          stars
                        </span>
                        {INITIAL_MESSAGES[1].author}
                      </div>
                      <span className="font-body-sm text-[11px] text-on-surface-variant">
                        {INITIAL_MESSAGES[1].timestamp}
                      </span>
                    </div>
                    <div className="max-w-[88%] sm:max-w-[78%] rounded-[1rem] rounded-tl-sm p-4 bg-gradient-to-br from-secondary-fixed/30 via-surface-container-lowest/90 to-surface-container-low backdrop-blur-md shadow-[0_8px_24px_-4px_rgba(201,150,50,0.12)] ring-1 ring-secondary-container/40 text-on-surface">
                      <p className="font-body-md text-body-md leading-relaxed mb-2">
                        {INITIAL_MESSAGES[1].text}
                      </p>
                      <div className="flex items-center gap-1.5 text-secondary text-xs font-semibold">
                        <span className="material-symbols-outlined material-symbols-filled text-[15px]">
                          celebration
                        </span>
                        <span>{INITIAL_MESSAGES[1].badgeText}</span>
                      </div>
                    </div>
                  </div>

                  {/* Private Google Meet Relay Card */}
                  <div className="my-3 mx-auto w-full max-w-xl">
                    <div className="rounded-[1rem] bg-gradient-to-r from-surface-container-lowest via-surface-container to-surface-container-lowest p-4 md:p-5 shadow-[0_10px_28px_-6px_rgba(201,150,50,0.16)] ring-1 ring-secondary-container/70 relative overflow-hidden">
                      <div className="absolute right-0 top-0 translate-x-4 -translate-y-4 w-32 h-32 rounded-full bg-secondary-fixed/40 blur-xl pointer-events-none" />
                      <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-start gap-3">
                          <div className="w-12 h-12 rounded-[0.75rem] bg-surface-container-lowest flex items-center justify-center shadow-md shrink-0">
                            <svg className="w-7 h-7" fill="none" viewBox="0 0 48 48">
                              <rect fill="#FFFFFF" height="48" rx="10" width="48" />
                              <path
                                d="M12 16C12 14.8954 12.8954 14 14 14H24V24H12V16Z"
                                fill="#00832D"
                              />
                              <path
                                d="M24 14H30C31.1046 14 32 14.8954 32 16V24H24V14Z"
                                fill="#0066DA"
                              />
                              <path
                                d="M12 24H24V34H14C12.8954 34 12 33.1046 12 32V24Z"
                                fill="#E53935"
                              />
                              <path
                                d="M24 24H32V32C32 33.1046 31.1046 34 30 34H24V24Z"
                                fill="#FFBA00"
                              />
                              <path
                                d="M32 20.5L37.8 16.2C38.3 15.8 39 16.2 39 16.8V31.2C39 31.8 38.3 32.2 37.8 31.8L32 27.5V20.5Z"
                                fill="#00AC47"
                              />
                            </svg>
                          </div>
                          <div className="flex flex-col">
                            <div className="flex items-center gap-2">
                              <span className="font-label-caps text-label-caps uppercase tracking-wider text-secondary font-bold">
                                Patron Video Sync Link
                              </span>
                              <span className="px-1.5 py-0.5 rounded-sm bg-primary-fixed text-on-primary-fixed-variant font-label-caps text-[10px] font-bold">
                                Active Relay
                              </span>
                            </div>
                            <span className="font-headline-sm text-headline-sm text-primary font-bold">
                              meet.google.com/mb-star-2025
                            </span>
                            <span className="font-body-sm text-xs text-on-surface-variant">
                              Live optional face-to-face video channel configured for Srinivas &amp;
                              Mahesh Babu.
                            </span>
                          </div>
                        </div>
                        <a
                          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-primary text-on-primary hover:bg-primary-container font-label-md text-label-md font-bold transition-all shadow-[0_6px_16px_rgba(0,58,46,0.25)] hover:shadow-[0_8px_20px_rgba(201,150,50,0.35)] shrink-0 group"
                          href="https://meet.google.com"
                          rel="noopener noreferrer"
                          target="_blank"
                        >
                          <span className="material-symbols-outlined text-lg group-hover:scale-110 transition-transform">
                            video_camera_front
                          </span>
                          <span>Join Google Meet</span>
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* Star Follow-up Message */}
                  <div className="flex flex-col items-start space-y-1">
                    <div className="flex items-center gap-2 ml-2">
                      <div className="flex items-center gap-1 font-label-caps text-label-caps text-secondary font-bold">
                        <span className="material-symbols-outlined material-symbols-filled text-[13px] text-secondary">
                          stars
                        </span>
                        Mahesh Babu
                      </div>
                      <span className="font-body-sm text-[11px] text-on-surface-variant">
                        6:32 PM
                      </span>
                    </div>
                    <div className="max-w-[85%] sm:max-w-[75%] rounded-[1rem] rounded-tl-sm p-4 bg-gradient-to-br from-secondary-fixed/20 to-surface-container-lowest backdrop-blur-md shadow-[0_6px_20px_rgba(201,150,50,0.08)] ring-1 ring-secondary-container/30 text-on-surface">
                      <p className="font-body-md text-body-md leading-relaxed">
                        Joined the Google Meet link as well, so glad to see you all smiling together
                        in Hyderabad! Here is an exclusive voice memo for Srinivas garu to cherish.
                      </p>
                    </div>
                  </div>

                  {/* Audio Memo Snippet */}
                  <div className="flex flex-col items-start space-y-1">
                    <div className="ml-2 flex items-center gap-2">
                      <span className="font-label-caps text-label-caps text-secondary font-bold">
                        Voice Note
                      </span>
                      <span className="font-body-sm text-[11px] text-on-surface-variant">
                        6:32 PM
                      </span>
                    </div>
                    <div className="w-full max-w-md rounded-[1rem] p-3.5 bg-gradient-to-br from-secondary-fixed/25 via-surface-container-lowest/90 to-surface-container-lowest backdrop-blur-md shadow-sm ring-1 ring-secondary-container/35">
                      <div className="flex items-center gap-3">
                        <button
                          aria-label={isAudioPlaying ? 'Pause voice note' : 'Play voice note'}
                          className="w-10 h-10 rounded-full bg-secondary text-on-secondary flex items-center justify-center shadow-md hover:scale-105 transition-transform shrink-0"
                          type="button"
                          onClick={() => setIsAudioPlaying((prev) => !prev)}
                        >
                          <span className="material-symbols-outlined material-symbols-filled text-2xl">
                            {isAudioPlaying ? 'pause' : 'play_arrow'}
                          </span>
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-label-md text-xs font-semibold text-primary truncate max-w-[200px]">
                              Mahesh_Special_Bday_Blessing.m4a
                            </span>
                            <span className="font-label-caps text-[11px] text-secondary font-bold">
                              0:18
                            </span>
                          </div>
                          <div className="flex items-center gap-0.5 h-6">
                            {WAVEFORM_BARS.map((bar, idx) => (
                              <span
                                key={idx}
                                className={`w-1 rounded-full ${bar.height} ${
                                  bar.active ? 'bg-secondary' : 'bg-secondary/40'
                                } ${isAudioPlaying || bar.pulse ? 'animate-pulse' : ''}`}
                              />
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Extra Live Messages */}
              {extraMessages.map((msg) =>
                msg.sender === 'system' ? (
                  <div key={msg.id} className="flex justify-center my-2">
                    <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-surface-container-high/80 text-on-surface-variant text-center shadow-sm">
                      <span className="material-symbols-outlined text-secondary text-[16px]">
                        video_call
                      </span>
                      <span className="font-body-sm text-xs text-on-surface">{msg.text}</span>
                    </div>
                  </div>
                ) : (
                  <div key={msg.id} className="flex flex-col items-end space-y-1">
                    <div className="flex items-center gap-2 mr-2">
                      <span className="font-label-caps text-label-caps text-on-surface-variant">
                        {msg.author}
                      </span>
                      <span className="font-body-sm text-[11px] text-on-surface-variant">
                        {msg.timestamp}
                      </span>
                    </div>
                    <div className="max-w-[85%] sm:max-w-[75%] rounded-[1rem] rounded-tr-sm p-4 bg-surface-container-lowest shadow-[0_4px_16px_rgba(26,27,31,0.04)] ring-1 ring-white/90 text-on-surface">
                      <p className="font-body-md text-body-md leading-relaxed">{msg.text}</p>
                    </div>
                  </div>
                ),
              )}

              {/* Real-time Typing Bubble */}
              <div className="flex items-center gap-2 text-on-surface-variant pt-2 pl-2">
                <span className="w-2 h-2 rounded-full bg-secondary animate-bounce" />
                <span className="w-2 h-2 rounded-full bg-secondary animate-bounce [animation-delay:0.2s]" />
                <span className="w-2 h-2 rounded-full bg-secondary animate-bounce [animation-delay:0.4s]" />
                <span className="font-body-sm text-xs italic text-secondary">
                  Mahesh Babu is speaking &amp; typing...
                </span>
              </div>
            </div>

            {/* Chat Input Footer */}
            <div className="p-space-md bg-surface-container-lowest/90 backdrop-blur-xl border-t border-white/60">
              <form className="flex flex-col gap-2" onSubmit={handleSendMessage}>
                <div className="flex items-center gap-2">
                  <button
                    className="p-2.5 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                    title="Attach Gifting Media or Document"
                    type="button"
                  >
                    <span className="material-symbols-outlined text-[22px]">attach_file</span>
                  </button>
                  <button
                    className="p-2.5 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                    title="Record Audio Greeting"
                    type="button"
                  >
                    <span className="material-symbols-outlined text-[22px]">mic</span>
                  </button>
                  <div className="relative flex-1">
                    <input
                      className="w-full pl-4 pr-10 py-3 rounded-full bg-surface-container-low/80 focus:bg-surface-container-lowest text-on-surface placeholder:text-outline text-body-md focus:outline-none focus:ring-2 focus:ring-secondary/50 shadow-inner transition-all disabled:opacity-60"
                      disabled={isSessionFrozen}
                      placeholder={
                        isSessionFrozen
                          ? 'Session concluded. Chat input frozen at 00:00:00.'
                          : 'Type your message to Mahesh Babu...'
                      }
                      type="text"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                    />
                    <button
                      aria-label="Emoji"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-secondary"
                      type="button"
                    >
                      <span className="material-symbols-outlined text-[20px]">
                        sentiment_satisfied
                      </span>
                    </button>
                  </div>
                  <button
                    className="px-6 py-3 rounded-full bg-primary hover:bg-primary-container text-on-primary font-label-md text-label-md font-bold flex items-center gap-2 shadow-[0_6px_20px_-2px_rgba(0,58,46,0.35)] hover:shadow-[0_8px_24px_rgba(201,150,50,0.3)] transition-all disabled:opacity-50 disabled:pointer-events-none"
                    disabled={isSessionFrozen}
                    type="submit"
                  >
                    <span>Send</span>
                    <span className="material-symbols-outlined text-sm">send</span>
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row items-center justify-between text-on-surface-variant px-2 pt-1 gap-1">
                  <p className="font-body-sm text-[11px] leading-tight">
                    <span className="font-semibold text-secondary">Direct Messaging Active.</span>{' '}
                    Face-to-face video relayed via Google Meet link above. Session automatically
                    archives at 00:00:00.
                  </p>
                  <div className="flex items-center gap-1 font-label-caps text-[10px] text-primary font-bold shrink-0">
                    <span className="material-symbols-outlined text-[12px]">security</span>
                    <span>Tier-1 NDA Protected</span>
                  </div>
                </div>
              </form>
            </div>
          </GlassCard>

          {/* Right Column: Session Communication Hub & Deliverables Panel (4 cols) */}
          <div className="lg:col-span-4 flex flex-col gap-space-md">
            <GlassCard
              surface="1"
              className="rounded-[1.5rem] bg-surface-container-lowest/80 p-space-md lg:p-space-lg shadow-[0_12px_32px_-6px_rgba(201,150,50,0.1)] ring-1 ring-white/95"
            >
              <div className="flex items-center justify-between pb-space-sm mb-space-sm border-b border-surface-container-high/60">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-secondary-fixed/50 flex items-center justify-center text-secondary">
                    <span className="material-symbols-outlined text-lg">hub</span>
                  </div>
                  <h3 className="font-headline-sm text-headline-sm text-primary font-bold">
                    Private Google Meet Relay
                  </h3>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant font-label-caps text-label-caps font-bold shrink-0">
                  Session On
                </span>
              </div>

              <div className="space-y-space-sm">
                <div className="p-3 rounded-[1rem] bg-surface-container-low/70 flex items-start gap-3">
                  <span className="material-symbols-outlined text-secondary text-xl mt-0.5">
                    chat
                  </span>
                  <div>
                    <span className="font-label-caps text-label-caps text-secondary font-bold uppercase block">
                      Primary Channel
                    </span>
                    <span className="font-label-md text-label-md text-on-surface font-semibold">
                      10-Min Live Text &amp; Audio Stream
                    </span>
                    <p className="font-body-sm text-xs text-on-surface-variant">
                      Real-time bi-directional messaging with celebrity verified token.
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-[1rem] bg-gradient-to-br from-surface-container to-surface-container-low border border-secondary-container/40">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-primary text-base">
                        video_call
                      </span>
                      <span className="font-label-caps text-label-caps text-primary font-bold uppercase">
                        Video Integration
                      </span>
                    </div>
                    <span className="font-label-caps text-[10px] bg-secondary-fixed px-2 py-0.5 rounded-sm font-bold text-on-secondary-fixed">
                      Google Meet
                    </span>
                  </div>
                  <div className="bg-surface-container-lowest/90 rounded-[0.75rem] p-2.5 mb-3 shadow-inner flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-primary animate-ping shrink-0" />
                      <span className="font-label-md text-xs text-on-surface font-medium truncate">
                        meet.google.com/mb-star-2025
                      </span>
                    </div>
                    <button
                      className="p-1 rounded-sm hover:bg-surface-container text-on-surface-variant hover:text-on-surface shrink-0"
                      title="Copy Google Meet Link"
                      type="button"
                      onClick={handleCopyMeet}
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        {copiedMeet ? 'check' : 'content_copy'}
                      </span>
                    </button>
                  </div>
                  <a
                    className="w-full py-2.5 px-4 rounded-full bg-surface-container-lowest hover:bg-surface text-primary font-label-md text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all hover:shadow-md"
                    href="https://meet.google.com"
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <span className="material-symbols-outlined text-sm text-secondary">
                      open_in_new
                    </span>
                    <span>Open Google Meet Video Relay</span>
                  </a>
                </div>

                <button
                  className="w-full py-2.5 px-4 rounded-full bg-surface-container-high/60 hover:bg-surface-container-high text-on-surface font-label-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  type="button"
                  onClick={handleRepostMeet}
                >
                  <span className="material-symbols-outlined text-sm text-secondary">share</span>
                  <span>Re-post Meet Link to Chat Feed</span>
                </button>
              </div>
            </GlassCard>

            <GlassCard
              surface="1"
              className="rounded-[1.5rem] bg-surface-container-lowest/80 p-space-md lg:p-space-lg shadow-[0_12px_32px_-6px_rgba(201,150,50,0.1)] ring-1 ring-white/95"
            >
              <button
                type="button"
                aria-expanded={vaultOpen}
                onClick={() => setVaultOpen((prev) => !prev)}
                className="w-full flex items-center justify-between pb-space-sm border-b border-surface-container-high/60 text-left"
              >
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-primary-fixed flex items-center justify-center text-primary">
                    <span className="material-symbols-outlined text-lg">verified_user</span>
                  </div>
                  <h3 className="font-headline-sm text-headline-sm text-primary font-bold">
                    Deliverables Vault
                  </h3>
                </div>
                <span className="material-symbols-outlined text-on-surface-variant transition-transform duration-200">
                  {vaultOpen ? 'expand_less' : 'expand_more'}
                </span>
              </button>

              {vaultOpen && (
                <div className="pt-space-sm">
                  <ul className="space-y-3 mb-4">
                    <li className="flex items-start gap-2.5">
                      <span className="material-symbols-outlined material-symbols-filled text-secondary text-lg mt-0.5">
                        check_circle
                      </span>
                      <div className="flex flex-col">
                        <span className="font-label-md text-xs font-semibold text-on-surface">
                          10-Minute Real-Time Dialogue
                        </span>
                        <span className="font-body-sm text-[11px] text-on-surface-variant">
                          Uninterrupted direct session with star concierge supervision.
                        </span>
                      </div>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="material-symbols-outlined material-symbols-filled text-secondary text-lg mt-0.5">
                        check_circle
                      </span>
                      <div className="flex flex-col">
                        <span className="font-label-md text-xs font-semibold text-on-surface">
                          Digital Authenticity Certificate
                        </span>
                        <span className="font-body-sm text-[11px] text-on-surface-variant">
                          Digitally watermarked &amp; autographed by Mahesh Babu.
                        </span>
                      </div>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="material-symbols-outlined material-symbols-filled text-secondary text-lg mt-0.5">
                        check_circle
                      </span>
                      <div className="flex flex-col">
                        <span className="font-label-md text-xs font-semibold text-on-surface">
                          Archival Voice Note &amp; Transcript
                        </span>
                        <span className="font-body-sm text-[11px] text-on-surface-variant">
                          Permanent patron vault access post-session.
                        </span>
                      </div>
                    </li>
                  </ul>

                  <div className="p-3 rounded-[1rem] bg-surface-container-low/80">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-label-caps text-label-caps uppercase text-on-surface-variant font-bold">
                        Vault Sync Buffer
                      </span>
                      <span className="font-label-caps text-label-caps text-secondary font-bold">
                        87% Ready
                      </span>
                    </div>
                    <div className="w-full bg-surface-container-high rounded-full h-1.5 overflow-hidden">
                      <div className="bg-secondary h-1.5 rounded-full w-[87%]" />
                    </div>
                    <span className="font-body-sm text-[10px] text-on-surface-variant mt-1 block">
                      Audio and chat transcripts will auto-generate once the timer concludes.
                    </span>
                  </div>
                </div>
              )}
            </GlassCard>

            <div className="rounded-[1rem] bg-surface-container-high/50 p-4 flex items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-surface-container-lowest flex items-center justify-center text-secondary shadow-sm shrink-0">
                  <span className="material-symbols-outlined text-xl">support_agent</span>
                </div>
                <div>
                  <span className="font-label-md text-xs font-bold text-primary block">
                    Oberoi VIP Concierge Desk
                  </span>
                  <span className="font-body-sm text-[11px] text-on-surface-variant">
                    {conciergePinged
                      ? 'Officer Priya Anand notified — joining shortly'
                      : 'Officer Priya Anand is on stand-by'}
                  </span>
                </div>
              </div>
              <button
                className="px-3 py-1.5 rounded-full bg-surface-container-lowest text-secondary font-label-caps text-label-caps font-bold hover:bg-surface-container shadow-sm transition-colors shrink-0"
                type="button"
                onClick={() => setConciergePinged(true)}
              >
                {conciergePinged ? 'Pinged' : 'Ping Concierge'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
