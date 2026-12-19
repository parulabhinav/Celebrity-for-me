'use client';

import { useCallback, useEffect, useState } from 'react';

export interface WishlistItem {
  slug: string;
  displayName: string;
  headline: string;
  categoryLabel: string;
  rateInrFormatted?: string;
  addedAt: string;
}

const WISHLIST_KEY = 'cfm_wishlist';
const WISHLIST_EVENT = 'cfm-wishlist-changed';

export function readWishlist(): WishlistItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(WISHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WishlistItem[]) : [];
  } catch {
    return [];
  }
}

function writeWishlist(items: WishlistItem[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(items));
  window.dispatchEvent(new Event(WISHLIST_EVENT));
}

export function addToWishlist(item: Omit<WishlistItem, 'addedAt'>): WishlistItem[] {
  const current = readWishlist();
  if (current.some((entry) => entry.slug === item.slug)) {
    return current;
  }
  const next = [{ ...item, addedAt: new Date().toISOString() }, ...current];
  writeWishlist(next);
  return next;
}

export function removeFromWishlist(slug: string): WishlistItem[] {
  const next = readWishlist().filter((entry) => entry.slug !== slug);
  writeWishlist(next);
  return next;
}

export function toggleWishlistItem(item: Omit<WishlistItem, 'addedAt'>): {
  saved: boolean;
  items: WishlistItem[];
} {
  const current = readWishlist();
  const exists = current.some((entry) => entry.slug === item.slug);
  if (exists) {
    return { saved: false, items: removeFromWishlist(item.slug) };
  }
  return { saved: true, items: addToWishlist(item) };
}

export function useWishlist() {
  const [items, setItems] = useState<WishlistItem[]>([]);

  useEffect(() => {
    setItems(readWishlist());
    const sync = () => setItems(readWishlist());
    window.addEventListener(WISHLIST_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(WISHLIST_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const isSaved = useCallback(
    (slug: string) => items.some((entry) => entry.slug === slug),
    [items],
  );

  const toggle = useCallback((item: Omit<WishlistItem, 'addedAt'>) => {
    return toggleWishlistItem(item);
  }, []);

  const remove = useCallback((slug: string) => {
    return removeFromWishlist(slug);
  }, []);

  return { items, isSaved, toggle, remove };
}
