'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CelebrityShell } from '@/components/CelebrityShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { InitialsAvatar, InitialsCover } from '@cfm/ui/InitialsAvatar';
import { useAuth } from '@cfm/api/AuthContext';
import { isTalentManagerOnly } from '@cfm/api/ProtectedRoute';
import {
  listAccessibleTalentProfiles,
  updateTalentProfile,
  uploadMediaAssetFile,
  type AccessibleTalentProfile,
} from '@cfm/api/portal';

export default function PortalProfilePage() {
  const { user, isAuthenticated } = useAuth();
  const isManager = isTalentManagerOnly(user?.roles);
  const queryClient = useQueryClient();

  const { data: profiles = [], isLoading } = useQuery({
    queryKey: ['portal-profiles'],
    queryFn: listAccessibleTalentProfiles,
    enabled: isAuthenticated,
    retry: false,
  });

  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const activeProfile: AccessibleTalentProfile | undefined =
    profiles.find((p) => p.id === selectedProfileId) ?? profiles[0];

  const [displayName, setDisplayName] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [instagram, setInstagram] = useState('');
  const [youtube, setYoutube] = useState('');
  const [twitter, setTwitter] = useState('');
  const [website, setWebsite] = useState('');
  const [isDiscoverable, setIsDiscoverable] = useState(true);
  const [categoriesText, setCategoriesText] = useState('Cinema, Creators');
  const [languagesText, setLanguagesText] = useState('Telugu, Hindi, English');
  const [uploadingKind, setUploadingKind] = useState<'avatar' | 'cover' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!activeProfile) return;
    setSelectedProfileId(activeProfile.id);
    setDisplayName(activeProfile.displayName ?? '');
    setHeadline(activeProfile.headline ?? '');
    setBio(activeProfile.bio ?? '');
    setIsDiscoverable(Boolean(activeProfile.isDiscoverable));
    const links = activeProfile.socialLinks ?? {};
    setInstagram(links.instagram ?? '');
    setYoutube(links.youtube ?? '');
    setTwitter(links.x ?? links.twitter ?? '');
    setWebsite(links.website ?? '');
    if (links.categories) setCategoriesText(links.categories);
    if (links.languages) setLanguagesText(links.languages);
  }, [activeProfile]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!activeProfile) throw new Error('No profile selected');
      const socialLinks: Record<string, string> = {};
      if (instagram.trim()) socialLinks.instagram = instagram.trim();
      if (youtube.trim()) socialLinks.youtube = youtube.trim();
      if (twitter.trim()) socialLinks.x = twitter.trim();
      if (website.trim()) socialLinks.website = website.trim();
      if (categoriesText.trim()) socialLinks.categories = categoriesText.trim();
      if (languagesText.trim()) socialLinks.languages = languagesText.trim();

      const payload: Parameters<typeof updateTalentProfile>[1] = {
        displayName: displayName.trim(),
        headline: headline.trim() || null,
        bio: bio.trim() || null,
        socialLinks,
      };
      if (!isManager) {
        payload.isDiscoverable = isDiscoverable;
      }
      return updateTalentProfile(activeProfile.id, payload);
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Talent profile changes saved successfully.' });
      queryClient.invalidateQueries({ queryKey: ['portal-profiles'] });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Unable to save profile updates.';
      setFeedback({ type: 'error', text: msg });
    },
  });

  const handleImageUpload = async (
    kind: 'avatar' | 'cover',
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file || !activeProfile) return;
    setFeedback(null);
    setUploadingKind(kind);
    try {
      const uploaded = await uploadMediaAssetFile(
        kind === 'avatar' ? 'profile_avatar' : 'profile_cover',
        file,
      );
      await updateTalentProfile(activeProfile.id, {
        ...(kind === 'avatar'
          ? { profileImageAssetId: uploaded.id }
          : { coverImageAssetId: uploaded.id }),
      });
      await queryClient.invalidateQueries({ queryKey: ['portal-profiles'] });
      setFeedback({
        type: 'success',
        text: `${kind === 'avatar' ? 'Profile avatar' : 'Cover photo'} uploaded to ${uploaded.storageProvider.toUpperCase()} storage and saved.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to upload image.',
      });
    } finally {
      setUploadingKind(null);
      e.target.value = '';
    }
  };

  return (
    <CelebrityShell
      title="Celebrity Profile & Storefront"
      subtitle="Control how patrons discover your profile, bio, portfolio links, and availability toggle."
    >
      {isLoading ? (
        <GlassCard className="p-space-xl text-center font-body-sm text-on-surface-variant">
          Loading accessible talent profiles...
        </GlassCard>
      ) : !activeProfile ? (
        <GlassCard className="p-space-xl text-center space-y-2">
          <p className="font-display text-lg font-bold text-on-surface">No Talent Profile Found</p>
          <p className="font-body-sm text-on-surface-variant">
            Admin preview or uninitialized accounts do not have a celebrity profile attached yet.
          </p>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
          <div className="lg:col-span-8">
            <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
              {/* Avatar & Cover Media Upload Preview */}
              <div className="rounded-[0.9rem] overflow-hidden border border-outline-variant/25 bg-surface-container-low/60">
                <div className="relative h-40 w-full">
                  <InitialsCover
                    name={activeProfile.displayName}
                    imageUrl={activeProfile.coverImageUrl}
                    className="h-40 w-full"
                    initialsClassName="text-4xl"
                  />
                  <label className="absolute top-3 right-3 px-3 py-1.5 rounded-full bg-surface-container-lowest/90 text-primary text-[11px] font-bold cursor-pointer shadow-sm hover:bg-white">
                    {uploadingKind === 'cover' ? 'Uploading Cover...' : 'Upload Cover Photo'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      disabled={Boolean(uploadingKind)}
                      onChange={(e) => void handleImageUpload('cover', e)}
                    />
                  </label>
                </div>
                <div className="px-4 pb-4 -mt-8 relative flex flex-wrap items-end justify-between gap-3">
                  <div className="flex items-end gap-3">
                    <InitialsAvatar
                      name={activeProfile.displayName}
                      imageUrl={activeProfile.profileImageUrl}
                      size="xl"
                    />
                    <div className="pb-1">
                      <p className="font-display text-base font-bold text-on-surface">
                        {activeProfile.displayName}
                      </p>
                      <p className="text-[11px] text-on-surface-variant">
                        Stored on DBByte Object Storage (Fallback: Initials Placeholder)
                      </p>
                    </div>
                  </div>
                  <label className="px-3.5 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold cursor-pointer shadow-sm">
                    {uploadingKind === 'avatar' ? 'Uploading Avatar...' : 'Upload Profile Avatar'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      disabled={Boolean(uploadingKind)}
                      onChange={(e) => void handleImageUpload('avatar', e)}
                    />
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-outline-variant/25">
                <div className="flex items-center gap-2">
                  <span className="font-display text-xl font-bold text-on-surface">
                    {activeProfile.displayName}
                  </span>
                  {activeProfile.isPrimary && (
                    <span className="px-2.5 py-0.5 rounded-full bg-primary text-on-primary text-[10px] font-bold uppercase tracking-wider">
                      Primary Profile
                    </span>
                  )}
                  <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-bold uppercase">
                    {activeProfile.accessRole}
                  </span>
                </div>

                {profiles.length > 1 && (
                  <select
                    value={activeProfile.id}
                    onChange={(e) => setSelectedProfileId(e.target.value)}
                    className="px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs font-semibold"
                  >
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.displayName} (@{p.slug})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {feedback && (
                <div
                  className={`p-3 rounded-lg text-sm font-medium ${
                    feedback.type === 'success'
                      ? 'bg-primary-fixed text-on-primary-fixed'
                      : 'bg-error-container text-on-error-container'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setFeedback(null);
                  mutation.mutate();
                }}
                className="space-y-space-md"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                  <div>
                    <label className="block font-label-caps text-[11px] uppercase tracking-wider font-bold text-on-surface-variant mb-1">
                      Display Name
                    </label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm text-on-surface focus:outline-none focus:border-secondary"
                    />
                  </div>
                  <div>
                    <label className="block font-label-caps text-[11px] uppercase tracking-wider font-bold text-on-surface-variant mb-1">
                      Concierge Headline
                    </label>
                    <input
                      type="text"
                      value={headline}
                      onChange={(e) => setHeadline(e.target.value)}
                      placeholder="e.g., Tollywood Cinema Icon & Philanthropist"
                      className="w-full px-4 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm text-on-surface focus:outline-none focus:border-secondary"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-label-caps text-[11px] uppercase tracking-wider font-bold text-on-surface-variant mb-1">
                    Biography & Patron Guidance
                  </label>
                  <textarea
                    rows={4}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Share your legacy, charitable causes, and approved consultation topics..."
                    className="w-full px-4 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm text-on-surface focus:outline-none focus:border-secondary"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                  <div>
                    <label className="block font-label-caps text-[11px] uppercase tracking-wider font-bold text-on-surface-variant mb-1">
                      Categories (Reference Tags)
                    </label>
                    <input
                      type="text"
                      value={categoriesText}
                      onChange={(e) => setCategoriesText(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm text-on-surface focus:outline-none focus:border-secondary"
                    />
                  </div>
                  <div>
                    <label className="block font-label-caps text-[11px] uppercase tracking-wider font-bold text-on-surface-variant mb-1">
                      Spoken Languages
                    </label>
                    <input
                      type="text"
                      value={languagesText}
                      onChange={(e) => setLanguagesText(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm text-on-surface focus:outline-none focus:border-secondary"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                  <div>
                    <label className="block font-label-caps text-[11px] uppercase tracking-wider font-bold text-on-surface-variant mb-1">
                      Instagram URL / Handle
                    </label>
                    <input
                      type="text"
                      value={instagram}
                      onChange={(e) => setInstagram(e.target.value)}
                      placeholder="https://instagram.com/..."
                      className="w-full px-4 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm text-on-surface focus:outline-none focus:border-secondary"
                    />
                  </div>
                  <div>
                    <label className="block font-label-caps text-[11px] uppercase tracking-wider font-bold text-on-surface-variant mb-1">
                      YouTube Channel
                    </label>
                    <input
                      type="text"
                      value={youtube}
                      onChange={(e) => setYoutube(e.target.value)}
                      placeholder="https://youtube.com/@..."
                      className="w-full px-4 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm text-on-surface focus:outline-none focus:border-secondary"
                    />
                  </div>
                  <div>
                    <label className="block font-label-caps text-[11px] uppercase tracking-wider font-bold text-on-surface-variant mb-1">
                      X (Twitter)
                    </label>
                    <input
                      type="text"
                      value={twitter}
                      onChange={(e) => setTwitter(e.target.value)}
                      placeholder="https://x.com/..."
                      className="w-full px-4 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm text-on-surface focus:outline-none focus:border-secondary"
                    />
                  </div>
                  <div>
                    <label className="block font-label-caps text-[11px] uppercase tracking-wider font-bold text-on-surface-variant mb-1">
                      Official / Agency Website
                    </label>
                    <input
                      type="text"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-4 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm text-on-surface focus:outline-none focus:border-secondary"
                    />
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-surface-container-low/70 border border-outline-variant/25 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-bold text-on-surface">
                      Discovery Visibility Toggle
                    </p>
                    <p className="text-xs text-on-surface-variant">
                      {isManager
                        ? 'Only the primary talent owner can toggle public marketplace discoverability.'
                        : 'Pause or resume public patron discovery without affecting active bookings.'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={isDiscoverable}
                    disabled={isManager}
                    onChange={(e) => setIsDiscoverable(e.target.checked)}
                    className="w-5 h-5 accent-secondary cursor-pointer disabled:opacity-50"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={mutation.isPending}
                    className="px-6 py-3 rounded-full bg-secondary text-on-secondary font-bold text-sm shadow-sm hover:opacity-95 disabled:opacity-60"
                  >
                    {mutation.isPending ? 'Saving Changes...' : 'Save Celebrity Profile'}
                  </button>
                </div>
              </form>
            </GlassCard>
          </div>

          <div className="lg:col-span-4 space-y-space-md">
            <GlassCard surface="champagne" className="p-space-lg border border-secondary/30 space-y-3">
              <h3 className="font-display text-lg font-bold text-on-surface">
                Verification & Portfolio Assets
              </h3>
              <p className="font-body-sm text-xs text-on-surface-variant leading-relaxed">
                Public discovery badges automatically display once your KYC dossier is cleared by Trust & Safety.
              </p>
              <div className="space-y-2 pt-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-outline-variant/20">
                  <span className="text-on-surface-variant">Profile Slug</span>
                  <span className="font-mono font-bold text-on-surface">{activeProfile.slug}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-outline-variant/20">
                  <span className="text-on-surface-variant">Primary Status</span>
                  <span className="font-bold text-primary">
                    {activeProfile.isPrimary ? 'Primary Account' : 'Secondary Persona'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-on-surface-variant">KYC Status</span>
                  <span className="font-bold uppercase text-secondary">
                    {activeProfile.verificationStatus}
                  </span>
                </div>
              </div>
            </GlassCard>
          </div>
        </div>
      )}
    </CelebrityShell>
  );
}
