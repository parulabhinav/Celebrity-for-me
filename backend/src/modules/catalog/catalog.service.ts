import { z } from 'zod';
import { pool, withTransaction } from '../../config/database.js';
import { NotFoundError, ValidationError } from '../../shared/errors/index.js';
import { assertActorCanManageTalentProfile } from '../talent/talent.service.js';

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
             commercial_license_enabled = $7
         WHERE id = $1`,
        [
          offeringId,
          input.isEnabled,
          input.description ?? null,
          input.defaultDeliveryHours ?? null,
          input.expressEnabled,
          input.expressDeliveryHours ?? null,
          input.commercialLicenseEnabled,
        ],
      );
    } else {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO talent_service_offerings (
           talent_profile_id, service_id, is_enabled, description,
           default_delivery_hours, express_enabled, express_delivery_hours, commercial_license_enabled
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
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
    dayOfWeek: number;
    startTimeLocal: string;
    endTimeLocal: string;
    timezone: string;
    isActive: boolean;
  },
) {
  await assertActorCanManageTalentProfile(
    actorUserId,
    talentProfileId,
    'talent_availability:manage',
  );

  const res = await pool.query<{
    id: string;
    day_of_week: number;
    start_time_local: string;
    end_time_local: string;
    timezone: string;
    is_active: boolean;
  }>(
    `INSERT INTO talent_availability_rules (
       talent_profile_id, day_of_week, start_time_local, end_time_local, timezone, is_active
     ) VALUES ($1, $2, $3::time, $4::time, $5, $6)
     RETURNING id, day_of_week, start_time_local::text, end_time_local::text, timezone, is_active`,
    [
      talentProfileId,
      input.dayOfWeek,
      input.startTimeLocal,
      input.endTimeLocal,
      input.timezone,
      input.isActive,
    ],
  );

  const row = res.rows[0]!;
  return {
    id: row.id,
    talentProfileId,
    dayOfWeek: row.day_of_week,
    startTimeLocal: row.start_time_local,
    endTimeLocal: row.end_time_local,
    timezone: row.timezone,
    isActive: row.is_active,
  };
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
    verification_status: string;
    social_links_json: Record<string, string>;
  }>(
    `SELECT tp.id, tp.slug, tp.display_name, tp.headline, tp.bio,
            ta.verification_status, tp.social_links_json
     FROM talent_profiles tp
     JOIN talent_accounts ta ON ta.id = tp.talent_account_id
     WHERE ${whereClause}
     ORDER BY tp.is_primary DESC, tp.created_at DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );

  return {
    items: rowsRes.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      displayName: r.display_name,
      headline: r.headline,
      bio: r.bio,
      verificationStatus: r.verification_status,
      socialLinks: r.social_links_json,
    })),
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
    verification_status: string;
    social_links_json: Record<string, string>;
  }>(
    `SELECT tp.id, tp.slug, tp.display_name, tp.headline, tp.bio,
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

  const [catsRes, langsRes, offeringsRes] = await Promise.all([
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
  ]);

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
    verificationStatus: profile.verification_status,
    socialLinks: profile.social_links_json,
    categories: catsRes.rows,
    languages: langsRes.rows,
    offerings: [...offeringsMap.values()],
  };
}

export async function getPublicTalentAvailability(talentProfileId: string) {
  if (!z.string().uuid().safeParse(talentProfileId).success) {
    throw new ValidationError('Invalid talentProfileId format', [
      { field: 'id', issue: 'Must be a valid UUID' },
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

  const [rulesRes, blocksRes] = await Promise.all([
    pool.query<{
      id: string;
      day_of_week: number;
      start_time_local: string;
      end_time_local: string;
      timezone: string;
    }>(
      `SELECT id, day_of_week, start_time_local::text, end_time_local::text, timezone
       FROM talent_availability_rules
       WHERE talent_profile_id = $1 AND is_active = true
       ORDER BY day_of_week ASC, start_time_local ASC`,
      [talentProfileId],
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
  ]);

  return {
    talentProfileId,
    rules: rulesRes.rows.map((r) => ({
      id: r.id,
      dayOfWeek: r.day_of_week,
      startTimeLocal: r.start_time_local,
      endTimeLocal: r.end_time_local,
      timezone: r.timezone,
    })),
    blocks: blocksRes.rows.map((b) => ({
      id: b.id,
      blockType: b.block_type,
      startAt: b.start_at,
      endAt: b.end_at,
    })),
  };
}
