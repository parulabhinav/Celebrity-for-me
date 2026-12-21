'use client';

import React, { useEffect, useState } from 'react';

const GRADIENTS = [
  'from-primary via-primary-container to-secondary/80',
  'from-tertiary via-tertiary-container to-secondary/75',
  'from-primary-container via-surface-tint to-secondary-container/80',
  'from-secondary via-tertiary to-primary-container',
];

export function getInitials(name?: string | null, fallback = 'GP'): string {
  const cleaned = (name ?? '').trim();
  if (!cleaned) return fallback;
  const parts = cleaned
    .replace(/@.*/, '')
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) {
    return (parts[0]![0] ?? fallback[0] ?? 'P').toUpperCase();
  }
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function InitialsAvatar({
  name,
  imageUrl,
  fallbackInitials = 'GP',
  size = 'md',
  className = '',
}: {
  name?: string | null;
  imageUrl?: string | null;
  fallbackInitials?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const sizeClass =
    size === 'sm'
      ? 'w-7 h-7 text-[11px]'
      : size === 'lg'
        ? 'w-14 h-14 text-base'
        : size === 'xl'
          ? 'w-20 h-20 text-2xl'
          : 'w-8 h-8 text-xs';

  const initials = getInitials(name, fallbackInitials);

  if (imageUrl && !imgFailed) {
    return (
      <img
        src={imageUrl}
        alt={name || 'Profile'}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover ring-2 ring-secondary-container ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={name || 'Profile initials'}
      className={`${sizeClass} rounded-full bg-gradient-to-br from-primary via-primary-container to-secondary text-white flex items-center justify-center font-label-md font-bold ring-2 ring-secondary-container select-none ${className}`}
    >
      {initials}
    </div>
  );
}

export function InitialsCover({
  name,
  imageUrl,
  index = 0,
  className = '',
  imgClassName = '',
  initialsClassName = 'text-5xl',
}: {
  name?: string | null;
  imageUrl?: string | null;
  index?: number;
  className?: string;
  imgClassName?: string;
  initialsClassName?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const gradient = GRADIENTS[Math.abs(index) % GRADIENTS.length];
  const initials = getInitials(name, 'CF');

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br ${gradient} flex items-center justify-center ${className}`}
    >
      {imageUrl && !imgFailed ? (
        <img
          src={imageUrl}
          alt={name || 'Talent Cover'}
          onError={() => setImgFailed(true)}
          className={`w-full h-full object-cover object-top ${imgClassName}`}
        />
      ) : (
        <span
          className={`font-display-hero font-bold text-white/90 tracking-tight select-none ${initialsClassName}`}
        >
          {initials}
        </span>
      )}
    </div>
  );
}
