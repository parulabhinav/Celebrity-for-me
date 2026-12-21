'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CelebrityShell } from '@/components/CelebrityShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { InitialsCover } from '@cfm/ui/InitialsAvatar';
import { useAuth } from '@cfm/api/AuthContext';
import {
  addTalentPortfolioItem,
  deleteTalentPortfolioItem,
  listAccessibleTalentProfiles,
  listTalentPortfolio,
  uploadMediaAssetFile,
} from '@cfm/api/portal';

export default function PortalPortfolioPage() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const { data: profiles = [], isLoading: loadingProfiles } = useQuery({
    queryKey: ['portal-profiles'],
    queryFn: listAccessibleTalentProfiles,
    enabled: isAuthenticated,
    retry: false,
  });

  const primaryProfile = profiles.find((p) => p.isPrimary) ?? profiles[0];

  const { data: items = [], isLoading: loadingItems } = useQuery({
    queryKey: ['portal-portfolio', primaryProfile?.id],
    queryFn: () => listTalentPortfolio(primaryProfile!.id),
    enabled: Boolean(primaryProfile?.id),
    retry: false,
  });

  const [title, setTitle] = useState('');
  const [eventType, setEventType] = useState('Live Appearance');
  const [eventDate, setEventDate] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const uploadAndSaveMutation = useMutation({
    mutationFn: async () => {
      if (!primaryProfile) throw new Error('Create a talent profile first.');
      if (!selectedFile) throw new Error('Please choose an event photo to upload.');
      if (!title.trim()) throw new Error('Event title is required.');

      const media = await uploadMediaAssetFile('portfolio', selectedFile);
      return addTalentPortfolioItem(primaryProfile.id, {
        mediaAssetId: media.id,
        title: title.trim(),
        ...(eventType.trim() ? { eventType: eventType.trim() } : {}),
        ...(eventDate.trim() ? { eventDate: eventDate.trim() } : {}),
        ...(location.trim() ? { location: location.trim() } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
      });
    },
    onSuccess: () => {
      setTitle('');
      setLocation('');
      setEventDate('');
      setDescription('');
      setSelectedFile(null);
      setNotice({
        type: 'success',
        text: 'Past event photo uploaded to DBByte storage and added to your public profile gallery.',
      });
      queryClient.invalidateQueries({ queryKey: ['portal-portfolio', primaryProfile?.id] });
    },
    onError: (err: unknown) => {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save portfolio event.',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (itemId: string) => {
      if (!primaryProfile) throw new Error('No profile found');
      await deleteTalentPortfolioItem(primaryProfile.id, itemId);
    },
    onSuccess: () => {
      setNotice({ type: 'success', text: 'Portfolio item removed.' });
      queryClient.invalidateQueries({ queryKey: ['portal-portfolio', primaryProfile?.id] });
    },
  });

  return (
    <CelebrityShell
      title="Events & Portfolio Showcase"
      subtitle="Upload past appearance photos and event milestones stored in DBByte S3 to showcase on your public celebrity page."
    >
      {notice && (
        <div
          className={`p-space-md rounded-xl border text-sm font-medium ${
            notice.type === 'success'
              ? 'bg-primary-fixed/80 border-primary/30 text-on-primary-fixed'
              : 'bg-error-container border-error/30 text-on-error-container'
          }`}
        >
          {notice.text}
        </div>
      )}

      {loadingProfiles ? (
        <GlassCard className="p-space-xl text-center">Loading profile...</GlassCard>
      ) : !primaryProfile ? (
        <GlassCard className="p-space-xl text-center text-sm text-on-surface-variant">
          Create a talent profile first before adding past event photos.
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
          <div className="lg:col-span-5">
            <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
              <h2 className="font-display text-lg font-bold text-on-surface">
                Add Past Event Photo
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  uploadAndSaveMutation.mutate();
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                    Event Photo (JPEG/PNG/WebP · Max 50 MB)
                  </label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    required
                    onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                    className="w-full text-xs text-on-surface file:mr-3 file:py-2 file:px-4 file:rounded-full file:border-0 file:bg-primary file:text-on-primary file:font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                    Event Title
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Filmfare Gala Keynote"
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                      Event Type
                    </label>
                    <select
                      value={eventType}
                      onChange={(e) => setEventType(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                    >
                      <option value="Live Appearance">Live Appearance</option>
                      <option value="Brand Launch">Brand Launch</option>
                      <option value="Award Ceremony">Award Ceremony</option>
                      <option value="Virtual Summit">Virtual Summit</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                      Event Date
                    </label>
                    <input
                      type="date"
                      value={eventDate}
                      onChange={(e) => setEventDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                    Location (City / Venue)
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g., Taj Lands End, Mumbai"
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                    Notes / Highlights
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Brief description of the appearance or brand partnership..."
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={uploadAndSaveMutation.isPending}
                  className="w-full py-3 rounded-full bg-primary text-on-primary text-xs font-bold shadow-md disabled:opacity-60"
                >
                  {uploadAndSaveMutation.isPending
                    ? 'Uploading to DBByte...'
                    : 'Upload Event Photo to Showcase'}
                </button>
              </form>
            </GlassCard>
          </div>

          <div className="lg:col-span-7">
            <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-on-surface">
                  Published Event Gallery ({items.length})
                </h2>
              </div>

              {loadingItems ? (
                <p className="text-xs text-on-surface-variant">Loading event showcase...</p>
              ) : items.length === 0 ? (
                <div className="p-space-xl rounded-xl bg-surface-container-low/60 text-center space-y-2">
                  <span className="material-symbols-outlined text-4xl text-secondary">
                    photo_library
                  </span>
                  <p className="font-display text-base font-bold text-on-surface">
                    No Past Events Uploaded Yet
                  </p>
                  <p className="text-xs text-on-surface-variant">
                    Upload your past live appearances or brand events to build patron trust.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl overflow-hidden border border-outline-variant/25 bg-surface-container-low/70 flex flex-col"
                    >
                      <InitialsCover
                        name={item.title || primaryProfile.displayName}
                        imageUrl={item.imageUrl}
                        className="h-40 w-full"
                        initialsClassName="text-3xl"
                      />
                      <div className="p-3 space-y-1 flex-1 flex flex-col justify-between">
                        <div>
                          <p className="font-display text-sm font-bold text-on-surface">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-secondary font-semibold">
                            {[item.eventType, item.location, item.eventDate]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          {item.description && (
                            <p className="text-xs text-on-surface-variant mt-1 line-clamp-2">
                              {item.description}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(item.id)}
                          className="mt-2 self-end px-3 py-1 rounded-full bg-error-container text-on-error-container text-[11px] font-bold"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>
          </div>
        </div>
      )}
    </CelebrityShell>
  );
}
