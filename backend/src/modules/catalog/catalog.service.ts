import { z } from 'zod';
import { pool, withTransaction } from '../../config/database.js';
import { env } from '../../config/env.js';
import { BusinessRuleError, NotFoundError, ValidationError } from '../../shared/errors/index.js';
import { resolvePublicAssetUrl } from '../media/media.service.js';
import { assertActorCanManageTalentProfile } from '../talent/talent.service.js';
import {
  evaluateDateAvailability,
  getNextWeekWindow,
  type AvailabilityBlockRecord,
  type AvailabilityRuleRecord,
} from './nextWeekWindow.js';

const SHOUTOUT_TIERS = new Set([
  'shoutout_personal_base',
  'shoutout_express_surcharge',
  'shoutout_commercial_base',
]);

export async function listCanonicalServices() {
  const res = await pool.query<{
    id: string;
    code: string;
    name: string;
    pricing_mode: string;
    is_active: boolean;
  }>(
    `SELECT id, code, name, pricing_mode, is_active
     FROM services
     WHERE is_active = true
     ORDER BY CASE code
       WHEN 'personal_video_shoutout' THEN 1
       WHEN 'social_media_promotion' THEN 2
       WHEN 'brand_endorsement' THEN 3
       WHEN 'live_appearance_event' THEN 4
       ELSE 5
     END`,
  );

  return res.rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    pricingMode: r.pricing_mode,
    isActive: r.is_active,
  }));
}

export async function upsertTalentOffering(
  actorUserId: string,
  talentProfileId: string,
  input: {
    serviceCode: string;
    isEnabled: boolean;
    description?: string;
    defaultDeliveryHours?: number;
    expressEnabled: boolean;
    expressDeliveryHours?: number;
    commercialLicenseEnabled: boolean;
    configJson?: Record<string, unknown>;
    pricingTiers: Array<{ tierType: string; amountMinor: number; currency: string }>;
  },
) {
  for (const tier of input.pricingTiers) {
    if (input.serviceCode === 'personal_video_shoutout' && !SHOUTOUT_TIERS.has(tier.tierType)) {
      throw new ValidationError(
        `Tier '${tier.tierType}' is not valid for personal_video_shoutout`,
      );
    }
    if (
      input.serviceCode !== 'personal_video_shoutout' &&
      tier.tierType !== 'quote_starting_guide'
    ) {
      throw new ValidationError(
        `Quote-based service '${input.serviceCode}' only accepts 'quote_starting_guide' tier`,
      );
    }
  }

  return withTransaction(async (client) => {
    await assertActorCanManageTalentProfile(
      actorUserId,
      talentProfileId,
      'talent_offering:manage',
      client,
    );

    const svcRes = await client.query<{ id: string; code: string; name: string; pricing_mode: string }>(
      `SELECT id, code, name, pricing_mode FROM services WHERE code = $1 AND is_active = true`,
      [input.serviceCode],
    );
    const service = svcRes.rows[0];
    if (!service) {
      throw new NotFoundError(`Service '${input.serviceCode}' not found`);
    }

    const existingOffering = await client.query<{ id: string }>(
      `SELECT id FROM talent_service_offerings
       WHERE talent_profile_id = $1 AND service_id = $2 AND deleted_at IS NULL
       FOR UPDATE`,
      [talentProfileId, service.id],
    );

    let offeringId: string;
    if (existingOffering.rows[0]) {
      offeringId = existingOffering.rows[0].id;
      await client.query(
        `UPDATE talent_service_offerings
         SET is_enabled = $2,
             description = $3,
             default_delivery_hours = $4,
             express_enabled = $5,
             express_delivery_hours = $6,
             commercial_license_enabled = $7,
             config_json = COALESCE($8::jsonb, config_json)
         WHERE id = $1`,
        [
          offeringId,
          input.isEnabled,
          input.description ?? null,
          input.defaultDeliveryHours ?? null,
          input.expressEnabled,
          input.expressDeliveryHours ?? null,
          input.commercialLicenseEnabled,
          input.configJson ? JSON.stringify(input.configJson) : null,
        ],
      );
    } else {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO talent_service_offerings (
           talent_profile_id, service_id, is_enabled, description,
           default_delivery_hours, express_enabled, express_delivery_hours, commercial_license_enabled,
           config_json
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
         RETURNING id`,
        [
          talentProfileId,
          service.id,
          input.isEnabled,
          input.description ?? null,
          input.defaultDeliveryHours ?? null,
          input.expressEnabled,
          input.expressDeliveryHours ?? null,
          input.commercialLicenseEnabled,
          JSON.stringify(input.configJson ?? {}),
        ],
      );
      offeringId = inserted.rows[0]!.id;
    }

    const savedTiers = [];
    for (const tier of input.pricingTiers) {
      const tierRes = await client.query<{
        id: string;
        tier_type: string;
        amount_minor: string;
        currency: string;
      }>(
        `INSERT INTO service_pricing_tiers (offering_id, tier_type, amount_minor, currency)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (offering_id, tier_type) DO UPDATE
         SET amount_minor = EXCLUDED.amount_minor,
             currency = EXCLUDED.currency,
             is_active = true
         RETURNING id, tier_type, amount_minor::text, currency`,
        [offeringId, tier.tierType, tier.amountMinor, tier.currency.toUpperCase()],
      );
      const row = tierRes.rows[0]!;
      savedTiers.push({
        id: row.id,
        tierType: row.tier_type,
        amountMinor: Number(row.amount_minor),
        currency: row.currency,
      });
    }

    return {
      id: offeringId,
      talentProfileId,
      serviceCode: service.code,
      serviceName: service.name,
      pricingMode: service.pricing_mode,
      isEnabled: input.isEnabled,
      description: input.description ?? null,
      defaultDeliveryHours: input.defaultDeliveryHours ?? null,
      expressEnabled: input.expressEnabled,
      expressDeliveryHours: input.expressDeliveryHours ?? null,
      commercialLicenseEnabled: input.commercialLicenseEnabled,
      pricingTiers: savedTiers,
    };
  });
}

export async function addAvailabilityRule(
  actorUserId: string,
  talentProfileId: string,
  input: {
    dayOfWeek?: number;
    specificDate?: string;
    startTimeLocal: string;
    endTimeLocal: string;
    timezone: string;
    slotDurationMinutes: number;
    appearanceType: 'online' | 'offline';
    location?: string;
    isActive: boolean;
    isPublished?: boolean;
  },
) {
  await assertActorCanManageTalentProfile(
    actorUserId,
    talentProfileId,
    'talent_availability:manage',
  );

  const window = getNextWeekWindow(new Date(), input.timezone || 'Asia/Kolkata');
  if (input.specificDate) {
    if (input.specificDate <= window.todayIso) {
      throw new BusinessRuleError(
        'Availability slots cannot be created for today or past dates',
        'INVALID_AVAILABILITY_DATE',
      );
    }
    if (input.specificDate < window.weekStartDate || input.specificDate > window.weekEndDate) {
      throw new BusinessRuleError(
        `Availability slots can only be published within the next-week window (${window.weekStartDate} to ${window.weekEndDate})`,
        'OUTSIDE_NEXT_WEEK_WINDOW',
      );
    }
  }

  const computedDay =
    input.dayOfWeek !== undefined
      ? input.dayOfWeek
      : input.specificDate
        ? new Date(`${input.specificDate}T12:00:00Z`).getUTCDay()
        : 0;

  const isPublished = input.isPublished ?? true;

  const res = await pool.query<{
    id: string;
    day_of_week: number;
    specific_date: string | null;
    start_time_local: string;
    end_time_local: string;
    timezone: string;
    slot_duration_minutes: number;
    appearance_type: 'online' | 'offline';
    location: string | null;
    is_active: boolean;
    is_published: boolean;
  }>(
    `INSERT INTO talent_availability_rules (
       talent_profile_id, day_of_week, specific_date, start_time_local, end_time_local,
       timezone, slot_duration_minutes, appearance_type, location, is_active, is_published
     ) VALUES ($1, $2, $3::date, $4::time, $5::time, $6, $7, $8, $9, $10, $11)
     RETURNING id, day_of_week, specific_date::text, start_time_local::text, end_time_local::text,
               timezone, slot_duration_minutes, appearance_type, location, is_active, is_published`,
    [
      talentProfileId,
      computedDay,
      input.specificDate ?? null,
      input.startTimeLocal,
      input.endTimeLocal,
      input.timezone,
      input.slotDurationMinutes,
      input.appearanceType,
      input.location?.trim() || null,
      input.isActive,
      isPublished,
    ],
  );

  const row = res.rows[0]!;
  return {
    id: row.id,
    talentProfileId,
    dayOfWeek: row.day_of_week,
    specificDate: row.specific_date,
    startTimeLocal: row.start_time_local,
    endTimeLocal: row.end_time_local,
    timezone: row.timezone,
    slotDurationMinutes: row.slot_duration_minutes,
    appearanceType: row.appearance_type,
    location: row.location,
    isActive: row.is_active,
    isPublished: row.is_published,
  };
}

export async function deleteAvailabilityRule(
  actorUserId: string,
  talentProfileId: string,
  ruleId: string,
) {
  await assertActorCanManageTalentProfile(
    actorUserId,
    talentProfileId,
    'talent_availability:manage',
  );
  if (!z.string().uuid().safeParse(ruleId).success) {
    throw new ValidationError('Invalid ruleId format');
  }
  const res = await pool.query(
    `DELETE FROM talent_availability_rules WHERE id = $1 AND talent_profile_id = $2`,
    [ruleId, talentProfileId],
  );
  if ((res.rowCount ?? 0) === 0) {
    throw new NotFoundError('Availability rule not found');
  }
  return { deleted: true, ruleId };
}

export async function deleteAvailabilityBlock(
  actorUserId: string,
  talentProfileId: string,
  blockId: string,
) {
  await assertActorCanManageTalentProfile(
    actorUserId,
    talentProfileId,
    'talent_availability:manage',
  );
  if (!z.string().uuid().safeParse(blockId).success) {
    throw new ValidationError('Invalid blockId format');
  }
  const res = await pool.query(
    `DELETE FROM talent_availability_blocks
     WHERE id = $1 AND talent_profile_id = $2 AND block_type = 'manual_blackout'`,
    [blockId, talentProfileId],
  );
  if ((res.rowCount ?? 0) === 0) {
    throw new NotFoundError('Availability blackout block not found');
  }
  return { deleted: true, blockId };
}

export async function listTalentPortfolioItems(
  actorUserId: string,
  talentProfileId: string,
) {
  await assertActorCanManageTalentProfile(
    actorUserId,
    talentProfileId,
    'talent_profile:update_permitted',
  );

  const res = await pool.query<{
    id: string;
    talent_profile_id: string;
    media_asset_id: string;
    title: string | null;
    description: string | null;
    event_date: string | null;
    location: string | null;
    event_type: string | null;
    sort_order: number;
    created_at: Date;
  }>(
    `SELECT id, talent_profile_id, media_asset_id, title, description,
            event_date::text, location, event_type, sort_order, created_at
     FROM talent_portfolio_items
     WHERE talent_profile_id = $1
     ORDER BY COALESCE(event_date, created_at::date) DESC, created_at DESC`,
    [talentProfileId],
  );

  return Promise.all(
    res.rows.map(async (row) => ({
      id: row.id,
      talentProfileId: row.talent_profile_id,
      mediaAssetId: row.media_asset_id,
      imageUrl: await resolvePublicAssetUrl(row.media_asset_id),
      title: row.title,
      description: row.description,
      eventDate: row.event_date,
      location: row.location,
      eventType: row.event_type,
      sortOrder: row.sort_order,
      createdAt: row.created_at,
    })),
  );
}

export async function addTalentPortfolioItem(
  actorUserId: string,
  talentProfileId: string,
  input: {
    mediaAssetId: string;
    title: string;
    description?: string;
    eventDate?: string;
    location?: string;
    eventType?: string;
  },
) {
  await assertActorCanManageTalentProfile(
    actorUserId,
    talentProfileId,
    'talent_profile:update_permitted',
  );

  const mediaRes = await pool.query<{ id: string }>(
    `SELECT id FROM media_assets WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
    [input.mediaAssetId],
  );
  if (mediaRes.rows.length === 0) {
    throw new NotFoundError('Referenced portfolio media asset not found');
  }

  const res = await pool.query<{
    id: string;
    talent_profile_id: string;
    media_asset_id: string;
    title: string | null;
    description: string | null;
    event_date: string | null;
    location: string | null;
    event_type: string | null;
    sort_order: number;
    created_at: Date;
  }>(
    `INSERT INTO talent_portfolio_items (
       talent_profile_id, media_asset_id, title, description, event_date, location, event_type
     ) VALUES ($1, $2, $3, $4, $5::date, $6, $7)
     RETURNING id, talent_profile_id, media_asset_id, title, description,
               event_date::text, location, event_type, sort_order, created_at`,
    [
      talentProfileId,
      input.mediaAssetId,
      input.title.trim(),
      input.description?.trim() || null,
      input.eventDate ?? null,
      input.location?.trim() || null,
      input.eventType?.trim() || null,
    ],
  );

  const row = res.rows[0]!;
  return {
    id: row.id,
    talentProfileId: row.talent_profile_id,
    mediaAssetId: row.media_asset_id,
    imageUrl: await resolvePublicAssetUrl(row.media_asset_id),
    title: row.title,
    description: row.description,
    eventDate: row.event_date,
    location: row.location,
    eventType: row.event_type,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
  };
}

export async function deleteTalentPortfolioItem(
  actorUserId: string,
  talentProfileId: string,
  itemId: string,
) {
  await assertActorCanManageTalentProfile(
    actorUserId,
    talentProfileId,
    'talent_profile:update_permitted',
  );
  if (!z.string().uuid().safeParse(itemId).success) {
    throw new ValidationError('Invalid itemId format');
  }
  const res = await pool.query(
    `DELETE FROM talent_portfolio_items WHERE id = $1 AND talent_profile_id = $2`,
    [itemId, talentProfileId],
  );
  if ((res.rowCount ?? 0) === 0) {
    throw new NotFoundError('Portfolio item not found');
  }
  return { deleted: true, itemId };
}

export async function addAvailabilityBlock(
  actorUserId: string,
  talentProfileId: string,
  input: { startAt: string; endAt: string; reason?: string },
) {
  await assertActorCanManageTalentProfile(
    actorUserId,
    talentProfileId,
    'talent_availability:manage',
  );

  const res = await pool.query<{
    id: string;
    block_type: string;
    start_at: Date;
    end_at: Date;
    reason: string | null;
  }>(
    `INSERT INTO talent_availability_blocks (
       talent_profile_id, block_type, start_at, end_at, reason
     ) VALUES ($1, 'manual_blackout', $2::timestamptz, $3::timestamptz, $4)
     RETURNING id, block_type, start_at, end_at, reason`,
    [talentProfileId, input.startAt, input.endAt, input.reason ?? null],
  );

  const row = res.rows[0]!;
  return {
    id: row.id,
    talentProfileId,
    blockType: row.block_type,
    startAt: row.start_at,
    endAt: row.end_at,
    reason: row.reason,
  };
}

export async function discoverVerifiedTalents(input: {
  page: number;
  limit: number;
  q?: string;
  category?: string;
  language?: string;
  serviceCode?: string;
}) {
  const offset = (input.page - 1) * input.limit;
  const conditions: string[] = [
    "ta.verification_status = 'verified'",
    'tp.is_discoverable = true',
    'tp.deleted_at IS NULL',
  ];
  const params: unknown[] = [];

  if (input.q) {
    params.push(`%${input.q}%`);
    conditions.push(`(tp.display_name ILIKE $${params.length} OR tp.headline ILIKE $${params.length})`);
  }

  if (input.category) {
    params.push(input.category);
    conditions.push(
      `EXISTS (SELECT 1 FROM talent_profile_categories tpc JOIN categories c ON c.id = tpc.category_id WHERE tpc.talent_profile_id = tp.id AND c.slug = $${params.length})`,
    );
  }

  if (input.language) {
    params.push(input.language);
    conditions.push(
      `EXISTS (SELECT 1 FROM talent_profile_languages tpl JOIN languages l ON l.id = tpl.language_id WHERE tpl.talent_profile_id = tp.id AND l.code = $${params.length})`,
    );
  }

  if (input.serviceCode) {
    params.push(input.serviceCode);
    conditions.push(
      `EXISTS (SELECT 1 FROM talent_service_offerings tso JOIN services s ON s.id = tso.service_id WHERE tso.talent_profile_id = tp.id AND tso.is_enabled = true AND tso.deleted_at IS NULL AND s.code = $${params.length})`,
    );
  }

  const whereClause = conditions.join(' AND ');

  const countRes = await pool.query<{ total: string }>(
    `SELECT COUNT(*)::text AS total
     FROM talent_profiles tp
     JOIN talent_accounts ta ON ta.id = tp.talent_account_id
     WHERE ${whereClause}`,
    params,
  );

  const listParams = [...params, input.limit, offset];
  const rowsRes = await pool.query<{
    id: string;
    slug: string;
    display_name: string;
    headline: string | null;
    bio: string | null;
    profile_image_asset_id: string | null;
    cover_image_asset_id: string | null;
    verification_status: string;
    social_links_json: Record<string, string>;
    completed_bookings_count: string;
  }>(
    `SELECT tp.id, tp.slug, tp.display_name, tp.headline, tp.bio,
            tp.profile_image_asset_id, tp.cover_image_asset_id,
            ta.verification_status, tp.social_links_json,
            (SELECT COUNT(*)::text FROM bookings b
             WHERE b.talent_profile_id = tp.id AND b.booking_status = 'completed') AS completed_bookings_count
     FROM talent_profiles tp
     JOIN talent_accounts ta ON ta.id = tp.talent_account_id
     WHERE ${whereClause}
     ORDER BY tp.is_primary DESC, tp.created_at DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );

  const items = await Promise.all(
    rowsRes.rows.map(async (r) => {
      const [profileImageUrl, coverImageUrl] = await Promise.all([
        resolvePublicAssetUrl(r.profile_image_asset_id),
        resolvePublicAssetUrl(r.cover_image_asset_id),
      ]);
      return {
        id: r.id,
        slug: r.slug,
        displayName: r.display_name,
        headline: r.headline,
        bio: r.bio,
        profileImageUrl,
        coverImageUrl,
        completedBookingsCount: Number(r.completed_bookings_count ?? '0'),
        verificationStatus: r.verification_status,
        socialLinks: r.social_links_json,
      };
    }),
  );

  return {
    items,
    totalItems: Number(countRes.rows[0]?.total ?? '0'),
  };
}

export async function getPublicTalentBySlug(slug: string) {
  const profileRes = await pool.query<{
    id: string;
    slug: string;
    display_name: string;
    headline: string | null;
    bio: string | null;
    profile_image_asset_id: string | null;
    cover_image_asset_id: string | null;
    verification_status: string;
    social_links_json: Record<string, string>;
  }>(
    `SELECT tp.id, tp.slug, tp.display_name, tp.headline, tp.bio,
            tp.profile_image_asset_id, tp.cover_image_asset_id,
            ta.verification_status, tp.social_links_json
     FROM talent_profiles tp
     JOIN talent_accounts ta ON ta.id = tp.talent_account_id
     WHERE tp.slug = $1
       AND ta.verification_status = 'verified'
       AND tp.is_discoverable = true
       AND tp.deleted_at IS NULL
     LIMIT 1`,
    [slug],
  );

  const profile = profileRes.rows[0];
  if (!profile) {
    throw new NotFoundError('Verified talent profile not found');
  }

  const [catsRes, langsRes, offeringsRes, completedRes, portfolioRes, profileImageUrl, coverImageUrl] =
    await Promise.all([
      pool.query<{ slug: string; name: string }>(
        `SELECT c.slug, c.name
         FROM talent_profile_categories tpc
         JOIN categories c ON c.id = tpc.category_id
         WHERE tpc.talent_profile_id = $1`,
        [profile.id],
      ),
      pool.query<{ code: string; name: string }>(
        `SELECT l.code, l.name
         FROM talent_profile_languages tpl
         JOIN languages l ON l.id = tpl.language_id
         WHERE tpl.talent_profile_id = $1`,
        [profile.id],
      ),
      pool.query<{
        offering_id: string;
        service_code: string;
        service_name: string;
        pricing_mode: string;
        description: string | null;
        default_delivery_hours: number | null;
        express_enabled: boolean;
        express_delivery_hours: number | null;
        commercial_license_enabled: boolean;
        config_json: Record<string, unknown>;
        tier_type: string | null;
        amount_minor: string | null;
        currency: string | null;
      }>(
        `SELECT tso.id AS offering_id,
                s.code AS service_code,
                s.name AS service_name,
                s.pricing_mode,
                tso.description,
                tso.default_delivery_hours,
                tso.express_enabled,
                tso.express_delivery_hours,
                tso.commercial_license_enabled,
                tso.config_json,
                spt.tier_type,
                spt.amount_minor::text,
                spt.currency
         FROM talent_service_offerings tso
         JOIN services s ON s.id = tso.service_id
         LEFT JOIN service_pricing_tiers spt ON spt.offering_id = tso.id AND spt.is_active = true
         WHERE tso.talent_profile_id = $1
           AND tso.is_enabled = true
           AND tso.deleted_at IS NULL
         ORDER BY s.code, spt.tier_type`,
        [profile.id],
      ),
      pool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM bookings
         WHERE talent_profile_id = $1 AND booking_status = 'completed'`,
        [profile.id],
      ),
      pool.query<{
        id: string;
        media_asset_id: string;
        title: string | null;
        description: string | null;
        event_date: string | null;
        location: string | null;
        event_type: string | null;
        created_at: Date;
      }>(
        `SELECT id, media_asset_id, title, description, event_date::text,
                location, event_type, created_at
         FROM talent_portfolio_items
         WHERE talent_profile_id = $1
         ORDER BY COALESCE(event_date, created_at::date) DESC, created_at DESC`,
        [profile.id],
      ),
      resolvePublicAssetUrl(profile.profile_image_asset_id),
      resolvePublicAssetUrl(profile.cover_image_asset_id),
    ]);

  const portfolioItems = await Promise.all(
    portfolioRes.rows.map(async (item) => ({
      id: item.id,
      mediaAssetId: item.media_asset_id,
      imageUrl: await resolvePublicAssetUrl(item.media_asset_id),
      title: item.title,
      description: item.description,
      eventDate: item.event_date,
      location: item.location,
      eventType: item.event_type,
      createdAt: item.created_at,
    })),
  );

  const offeringsMap = new Map<
    string,
    {
      id: string;
      serviceCode: string;
      serviceName: string;
      pricingMode: string;
      description: string | null;
      defaultDeliveryHours: number | null;
      expressEnabled: boolean;
      expressDeliveryHours: number | null;
      commercialLicenseEnabled: boolean;
      configJson: Record<string, unknown>;
      pricingTiers: Array<{ tierType: string; amountMinor: number; currency: string }>;
    }
  >();

  for (const row of offeringsRes.rows) {
    let entry = offeringsMap.get(row.offering_id);
    if (!entry) {
      entry = {
        id: row.offering_id,
        serviceCode: row.service_code,
        serviceName: row.service_name,
        pricingMode: row.pricing_mode,
        description: row.description,
        defaultDeliveryHours: row.default_delivery_hours,
        expressEnabled: row.express_enabled,
        expressDeliveryHours: row.express_delivery_hours,
        commercialLicenseEnabled: row.commercial_license_enabled,
        configJson: row.config_json ?? {},
        pricingTiers: [],
      };
      offeringsMap.set(row.offering_id, entry);
    }
    if (row.tier_type && row.amount_minor !== null && row.currency) {
      entry.pricingTiers.push({
        tierType: row.tier_type,
        amountMinor: Number(row.amount_minor),
        currency: row.currency,
      });
    }
  }

  return {
    id: profile.id,
    slug: profile.slug,
    displayName: profile.display_name,
    headline: profile.headline,
    bio: profile.bio,
    profileImageUrl,
    coverImageUrl,
    completedBookingsCount: Number(completedRes.rows[0]?.total ?? '0'),
    verificationStatus: profile.verification_status,
    socialLinks: profile.social_links_json,
    categories: catsRes.rows,
    languages: langsRes.rows,
    offerings: [...offeringsMap.values()],
    portfolioItems,
  };
}

export async function getPublicBookingConfig() {
  const raw = (process.env.BOOKING_FLOW_MODE ?? env.BOOKING_FLOW_MODE ?? 'PAY_FIRST').trim().toUpperCase();
  return {
    bookingFlowMode: raw === 'ACCEPT_FIRST' ? ('ACCEPT_FIRST' as const) : ('PAY_FIRST' as const),
  };
}

export async function getTalentAvailabilityForPortal(
  actorUserId: string,
  talentProfileId: string,
) {
  await assertActorCanManageTalentProfile(
    actorUserId,
    talentProfileId,
    'talent_availability:manage',
  );

  const window = getNextWeekWindow();
  const [rulesRes, blocksRes, pubRes] = await Promise.all([
    pool.query<{
      id: string;
      day_of_week: number;
      specific_date: string | null;
      start_time_local: string;
      end_time_local: string;
      timezone: string;
      slot_duration_minutes: number;
      appearance_type: 'online' | 'offline';
      location: string | null;
      is_active: boolean;
      is_published: boolean;
    }>(
      `SELECT id, day_of_week, specific_date::text, start_time_local::text, end_time_local::text,
              timezone, slot_duration_minutes, appearance_type, location, is_active, is_published
       FROM talent_availability_rules
       WHERE talent_profile_id = $1
         AND is_active = true
         AND (specific_date IS NULL OR specific_date >= $2::date)
       ORDER BY specific_date ASC NULLS LAST, day_of_week ASC, start_time_local ASC`,
      [talentProfileId, window.weekStartDate],
    ),
    pool.query<{
      id: string;
      block_type: string;
      start_at: Date;
      end_at: Date;
      reason: string | null;
    }>(
      `SELECT id, block_type, start_at, end_at, reason
       FROM talent_availability_blocks
       WHERE talent_profile_id = $1 AND end_at > now()
       ORDER BY start_at ASC`,
      [talentProfileId],
    ),
    pool.query<{ published_at: Date }>(
      `SELECT published_at FROM talent_availability_publications
       WHERE talent_profile_id = $1 AND week_start_date = $2::date
       LIMIT 1`,
      [talentProfileId, window.weekStartDate],
    ),
  ]);

  const rules = rulesRes.rows.map((r) => ({
    id: r.id,
    dayOfWeek: r.day_of_week,
    specificDate: r.specific_date,
    startTimeLocal: r.start_time_local,
    endTimeLocal: r.end_time_local,
    timezone: r.timezone,
    slotDurationMinutes: r.slot_duration_minutes,
    appearanceType: r.appearance_type,
    location: r.location,
    isActive: r.is_active,
    isPublished: r.is_published,
  }));

  const blocks = blocksRes.rows.map((b) => ({
    id: b.id,
    blockType: b.block_type,
    startAt: b.start_at,
    endAt: b.end_at,
    reason: b.reason,
  }));

  const weekExplicitlyPublished = pubRes.rows.length > 0;
  const hasSpecificPublished = rules.some(
    (r) =>
      r.isPublished &&
      r.specificDate !== null &&
      r.specificDate >= window.weekStartDate &&
      r.specificDate <= window.weekEndDate,
  );
  const published = weekExplicitlyPublished || hasSpecificPublished;

  const dates = window.dates.map((dateIso) =>
    evaluateDateAvailability({
      dateIso,
      window,
      rules: rules.map((r) => ({ ...r, isPublished: true })),
      blocks,
      weekExplicitlyPublished: true,
    }),
  );

  return {
    talentProfileId,
    nextWeekWindow: window,
    published,
    publishedAt: pubRes.rows[0]?.published_at ?? null,
    rules,
    blocks,
    dates,
  };
}

export async function publishNextWeekAvailability(
  actorUserId: string,
  talentProfileId: string,
  input: {
    weekStartDate?: string;
    rules?: Array<{
      dayOfWeek?: number;
      specificDate?: string;
      startTimeLocal: string;
      endTimeLocal: string;
      timezone: string;
      slotDurationMinutes: number;
      appearanceType: 'online' | 'offline';
      location?: string;
      isActive: boolean;
    }>;
  },
) {
  await assertActorCanManageTalentProfile(
    actorUserId,
    talentProfileId,
    'talent_availability:manage',
  );

  const window = getNextWeekWindow();
  if (input.weekStartDate && input.weekStartDate !== window.weekStartDate) {
    throw new BusinessRuleError(
      `Only next week starting ${window.weekStartDate} can be published right now`,
      'INVALID_PUBLICATION_WEEK',
    );
  }

  await withTransaction(async (client) => {
    if (input.rules && input.rules.length > 0) {
      for (const rule of input.rules) {
        if (
          rule.specificDate &&
          (rule.specificDate < window.weekStartDate || rule.specificDate > window.weekEndDate)
        ) {
          throw new BusinessRuleError(
            `Rule date ${rule.specificDate} is outside the next-week window (${window.weekStartDate} to ${window.weekEndDate})`,
            'OUTSIDE_NEXT_WEEK_WINDOW',
          );
        }
        const computedDay =
          rule.dayOfWeek !== undefined
            ? rule.dayOfWeek
            : rule.specificDate
              ? new Date(`${rule.specificDate}T12:00:00Z`).getUTCDay()
              : 0;
        await client.query(
          `INSERT INTO talent_availability_rules (
             talent_profile_id, day_of_week, specific_date, start_time_local, end_time_local,
             timezone, slot_duration_minutes, appearance_type, location, is_active, is_published
           ) VALUES ($1, $2, $3::date, $4::time, $5::time, $6, $7, $8, $9, $10, true)`,
          [
            talentProfileId,
            computedDay,
            rule.specificDate ?? null,
            rule.startTimeLocal,
            rule.endTimeLocal,
            rule.timezone,
            rule.slotDurationMinutes,
            rule.appearanceType,
            rule.location?.trim() || null,
            rule.isActive,
          ],
        );
      }
    }

    await client.query(
      `UPDATE talent_availability_rules
       SET is_published = true
       WHERE talent_profile_id = $1
         AND is_active = true
         AND (
           specific_date IS NULL
           OR (specific_date >= $2::date AND specific_date <= $3::date)
         )`,
      [talentProfileId, window.weekStartDate, window.weekEndDate],
    );

    await client.query(
      `INSERT INTO talent_availability_publications (
         talent_profile_id, week_start_date, published_at, published_by_user_id
       ) VALUES ($1, $2::date, now(), $3)
       ON CONFLICT (talent_profile_id, week_start_date) DO UPDATE
       SET published_at = now(),
           published_by_user_id = EXCLUDED.published_by_user_id`,
      [talentProfileId, window.weekStartDate, actorUserId],
    );
  });

  return getTalentAvailabilityForPortal(actorUserId, talentProfileId);
}

export async function getPublicTalentAvailability(
  talentProfileId: string,
  requestedDate?: string,
) {
  if (!z.string().uuid().safeParse(talentProfileId).success) {
    throw new ValidationError('Invalid talentProfileId format', [
      { field: 'id', issue: 'Must be a valid UUID' },
    ]);
  }
  if (requestedDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
    throw new ValidationError('Invalid date query parameter format (expected YYYY-MM-DD)', [
      { field: 'date', issue: 'Must be YYYY-MM-DD' },
    ]);
  }

  const profileRes = await pool.query<{ id: string }>(
    `SELECT tp.id
     FROM talent_profiles tp
     JOIN talent_accounts ta ON ta.id = tp.talent_account_id
     WHERE tp.id = $1
       AND ta.verification_status = 'verified'
       AND tp.is_discoverable = true
       AND tp.deleted_at IS NULL
     LIMIT 1`,
    [talentProfileId],
  );
  if (profileRes.rows.length === 0) {
    throw new NotFoundError('Verified talent profile not found');
  }

  const window = getNextWeekWindow();

  const [rulesRes, blocksRes, pubRes, bookedSlotsRes] = await Promise.all([
    pool.query<{
      id: string;
      day_of_week: number;
      specific_date: string | null;
      start_time_local: string;
      end_time_local: string;
      timezone: string;
      slot_duration_minutes: number;
      appearance_type: 'online' | 'offline';
      location: string | null;
      is_published: boolean;
    }>(
      `SELECT id, day_of_week, specific_date::text, start_time_local::text, end_time_local::text,
              timezone, slot_duration_minutes, appearance_type, location, is_published
       FROM talent_availability_rules
       WHERE talent_profile_id = $1
         AND is_active = true
         AND is_published = true
         AND (
           specific_date IS NULL
           OR (specific_date >= $2::date AND specific_date <= $3::date)
         )
       ORDER BY specific_date ASC NULLS LAST, day_of_week ASC, start_time_local ASC`,
      [talentProfileId, window.weekStartDate, window.weekEndDate],
    ),
    pool.query<{
      id: string;
      block_type: string;
      start_at: Date;
      end_at: Date;
    }>(
      `SELECT id, block_type, start_at, end_at
       FROM talent_availability_blocks
       WHERE talent_profile_id = $1 AND end_at > now()
       ORDER BY start_at ASC`,
      [talentProfileId],
    ),
    pool.query<{ published_at: Date }>(
      `SELECT published_at FROM talent_availability_publications
       WHERE talent_profile_id = $1 AND week_start_date = $2::date
       LIMIT 1`,
      [talentProfileId, window.weekStartDate],
    ),
    pool.query<{
      requested_date: string;
      requested_slot_start: string;
    }>(
      `SELECT requested_date::text, requested_slot_start
       FROM bookings
       WHERE talent_profile_id = $1
         AND requested_date IS NOT NULL
         AND requested_slot_start IS NOT NULL
         AND requested_date >= $2::date
         AND requested_date <= $3::date
         AND booking_status IN (
           'awaiting_talent_response',
           'pending_payment',
           'accepted',
           'in_progress',
           'delivered',
           'under_inspection',
           'completed'
         )`,
      [talentProfileId, window.weekStartDate, window.weekEndDate],
    ),
  ]);

  const bookedSlotKeys = new Set(
    bookedSlotsRes.rows.map(
      (b) => `${b.requested_date.slice(0, 10)}|${b.requested_slot_start.slice(0, 5)}`,
    ),
  );

  const rules: AvailabilityRuleRecord[] = rulesRes.rows.map((r) => ({
    id: r.id,
    dayOfWeek: r.day_of_week,
    specificDate: r.specific_date,
    startTimeLocal: r.start_time_local,
    endTimeLocal: r.end_time_local,
    timezone: r.timezone,
    slotDurationMinutes: r.slot_duration_minutes,
    appearanceType: r.appearance_type,
    location: r.location,
    isPublished: r.is_published,
  }));

  const blocks: AvailabilityBlockRecord[] = blocksRes.rows.map((b) => ({
    id: b.id,
    blockType: b.block_type,
    startAt: b.start_at,
    endAt: b.end_at,
  }));

  const weekExplicitlyPublished = pubRes.rows.length > 0;
  const hasSpecificNextWeekRules = rules.some(
    (r) =>
      r.specificDate !== null &&
      r.specificDate >= window.weekStartDate &&
      r.specificDate <= window.weekEndDate,
  );
  const published = weekExplicitlyPublished || hasSpecificNextWeekRules;

  const filterBookedSlots = (evalResult: ReturnType<typeof evaluateDateAvailability>) => {
    const remainingSlots = evalResult.slots.filter(
      (s) => !bookedSlotKeys.has(`${s.dateIso}|${s.startTimeLocal}`),
    );
    if (evalResult.slots.length > 0 && remainingSlots.length === 0) {
      return {
        ...evalResult,
        isBlocked: true,
        reason: 'All slots on this date are booked',
        slots: [],
      };
    }
    return {
      ...evalResult,
      slots: remainingSlots,
    };
  };

  const dates = window.dates.map((dateIso) =>
    filterBookedSlots(
      evaluateDateAvailability({
        dateIso,
        window,
        rules,
        blocks,
        weekExplicitlyPublished,
      }),
    ),
  );

  const requestedDateAvailability = requestedDate
    ? filterBookedSlots(
        evaluateDateAvailability({
          dateIso: requestedDate,
          window,
          rules,
          blocks,
          weekExplicitlyPublished,
        }),
      )
    : undefined;

  return {
    talentProfileId,
    nextWeekWindow: window,
    published,
    emptyReason: published ? null : 'No slots published for next week yet.',
    dates,
    ...(requestedDateAvailability ? { requestedDate: requestedDateAvailability } : {}),
    rules: rules.map(({ isPublished: _omit, ...rest }) => rest),
    blocks,
  };
}
