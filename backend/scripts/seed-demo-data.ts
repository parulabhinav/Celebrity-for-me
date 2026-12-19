/**
 * DEV ONLY — Idempotent Pilot Demo Data Seeder for CelebrityForMe (`celebrityforme_dev`)
 *
 * Run via:
 *   cd backend && npm run seed:demo
 *
 * Creates:
 *   - Canonical categories (Tollywood, Music, Sports, Creators, Indian Cinema) & languages
 *   - 8 verified talent profiles across all 4 categories with all 4 services + availability rules
 *   - 3 completed bookings with balanced double-entry ledger entries & public reviews
 *   - 1 pending talent verification (Vijay Deverakonda) for admin approval queue
 *   - 1 open dispute (CFM-DISP2025) for admin dispute resolution queue
 *   - 1 demo patron user (patron@celebrityforme.dev / PatronDemoPass123!)
 *   - 1 super_admin user (admin@celebrityforme.dev / AdminDemoPass123!)
 */
import { randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import type { PoolClient } from 'pg';
import { closePool, withTransaction } from '../src/config/database.js';
import { env } from '../src/config/env.js';

interface DemoTalentSeed {
  email: string;
  legalName: string;
  slug: string;
  displayName: string;
  headline: string;
  bio: string;
  categories: string[];
  languages: string[];
  shoutoutMinor: number;
  promoMinor: number;
  endorseMinor: number;
  eventMinor: number;
  verificationStatus: 'verified' | 'pending_review';
}

const DEMO_PASSWORD_TALENT = 'TalentDemoPass123!';
const DEMO_PASSWORD_MANAGER = 'ManagerDemoPass123!';
const DEMO_PASSWORD_PATRON = 'PatronDemoPass123!';
const DEMO_PASSWORD_ADMIN = 'AdminDemoPass123!';

const DETERMINISTIC_IDS = {
  completedBookings: [
    'b1000001-0000-4000-8000-000000000001',
    'b1000002-0000-4000-8000-000000000002',
    'b1000003-0000-4000-8000-000000000003',
  ],
  disputedBooking: 'd1500001-0000-4000-8000-000000000001',
  openDispute: 'd1500002-0000-4000-8000-000000000002',
} as const;

const CATEGORIES = [
  { slug: 'tollywood', name: 'Tollywood', sortOrder: 1 },
  { slug: 'music', name: 'Music', sortOrder: 2 },
  { slug: 'sports', name: 'Sports', sortOrder: 3 },
  { slug: 'creators', name: 'Creators', sortOrder: 4 },
  { slug: 'cinema', name: 'Indian Cinema', sortOrder: 5 },
] as const;

const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'hi', name: 'Hindi' },
  { code: 'te', name: 'Telugu' },
  { code: 'ta', name: 'Tamil' },
  { code: 'kn', name: 'Kannada' },
] as const;

const VERIFIED_TALENTS: DemoTalentSeed[] = [
  {
    email: 'mahesh.babu@celebrityforme.dev',
    legalName: 'Ghattamaneni Mahesh Babu (GMB Entertainment)',
    slug: 'mahesh-babu',
    displayName: 'Mahesh Babu',
    headline: 'Tollywood Superstar • Ghattamaneni Dynasty',
    bio: 'Celebrated Indian film icon and humanitarian. Dedicated to creating memorable personal moments through bespoke 1-on-1 shoutouts, mentorship, and iconic Telugu cinema dedications.',
    categories: ['tollywood', 'cinema'],
    languages: ['te', 'en', 'hi'],
    shoutoutMinor: 15000000, // ₹1,50,000
    promoMinor: 80000000, // ₹8,00,000
    endorseMinor: 250000000, // ₹25,00,000
    eventMinor: 500000000, // ₹50,00,000
    verificationStatus: 'verified',
  },
  {
    email: 'keerthy.suresh@celebrityforme.dev',
    legalName: 'Keerthy Suresh Menon',
    slug: 'keerthy-suresh',
    displayName: 'Keerthy Suresh',
    headline: 'National Award-Winning Actress • Mahanati',
    bio: 'Acclaimed South Indian actor celebrated across Telugu, Tamil, and Hindi cinema. Available for milestone celebration wishes, brand campaigns, and curated appearances.',
    categories: ['tollywood', 'cinema'],
    languages: ['te', 'ta', 'en'],
    shoutoutMinor: 7500000, // ₹75,000
    promoMinor: 40000000, // ₹4,00,000
    endorseMinor: 120000000, // ₹12,00,000
    eventMinor: 180000000, // ₹18,00,000
    verificationStatus: 'verified',
  },
  {
    email: 'ar.rahman@celebrityforme.dev',
    legalName: 'Allah Rakha Rahman (KM Musiq)',
    slug: 'ar-rahman',
    displayName: 'A.R. Rahman',
    headline: 'Oscar & Grammy Winning Maestro • Composer',
    bio: 'Global musical visionary and composer. Available for private artistic mentorship sessions, landmark cultural events, and bespoke patron dedications.',
    categories: ['music', 'cinema'],
    languages: ['ta', 'hi', 'en'],
    shoutoutMinor: 35000000, // ₹3,50,000
    promoMinor: 150000000, // ₹15,00,000
    endorseMinor: 450000000, // ₹45,00,000
    eventMinor: 750000000, // ₹75,00,000
    verificationStatus: 'verified',
  },
  {
    email: 'pv.sindhu@celebrityforme.dev',
    legalName: 'Pusarla Venkata Sindhu',
    slug: 'pv-sindhu',
    displayName: 'PV Sindhu',
    headline: 'Two-Time Olympic Medalist • Badminton Icon',
    bio: 'World Champion shuttler and youth sports inspiration. Empowering young athletes, corporate leadership forums, and personal milestone celebrations.',
    categories: ['sports', 'creators'],
    languages: ['te', 'en', 'hi'],
    shoutoutMinor: 9000000, // ₹90,000
    promoMinor: 50000000, // ₹5,00,000
    endorseMinor: 180000000, // ₹18,00,000
    eventMinor: 200000000, // ₹20,00,000
    verificationStatus: 'verified',
  },
  {
    email: 'technical.guruji@celebrityforme.dev',
    legalName: 'Gaurav Chaudhary Media LLP',
    slug: 'technical-guruji',
    displayName: 'Technical Guruji',
    headline: 'India’s Premier Tech Creator • 23M+ Subscribers',
    bio: 'Consumer technology authority and digital entrepreneur. Connecting with founders, tech enthusiasts, and global consumer electronics launches.',
    categories: ['creators', 'music'],
    languages: ['hi', 'en'],
    shoutoutMinor: 5000000, // ₹50,000
    promoMinor: 35000000, // ₹3,50,000
    endorseMinor: 100000000, // ₹10,00,000
    eventMinor: 120000000, // ₹12,00,000
    verificationStatus: 'verified',
  },
  {
    email: 'kriti.sanon@celebrityforme.dev',
    legalName: 'Kriti Sanon Productions Pvt Ltd',
    slug: 'kriti-sanon',
    displayName: 'Kriti Sanon',
    headline: 'National Award Actress & Producer • Pan-India Star',
    bio: 'Celebrated Bollywood and pan-India star, beauty entrepreneur, and producer. Available for heartfelt greetings, brand partnerships, and marquee galas.',
    categories: ['cinema', 'tollywood'],
    languages: ['hi', 'en', 'te'],
    shoutoutMinor: 12500000, // ₹1,25,000
    promoMinor: 75000000, // ₹7,50,000
    endorseMinor: 220000000, // ₹22,00,000
    eventMinor: 300000000, // ₹30,00,000
    verificationStatus: 'verified',
  },
  {
    email: 'rohit.sharma@celebrityforme.dev',
    legalName: 'Rohit Gurunath Sharma',
    slug: 'rohit-sharma',
    displayName: 'Rohit Sharma',
    headline: 'Indian Cricket Captain • The Hitman',
    bio: 'World-record ODI double-centurion and World Cup winning captain. Available for team inspiration messages, flagship brand endorsements, and corporate keynotes.',
    categories: ['sports', 'cinema'],
    languages: ['hi', 'en'],
    shoutoutMinor: 45000000, // ₹4,50,000
    promoMinor: 200000000, // ₹20,00,000
    endorseMinor: 600000000, // ₹60,00,000
    eventMinor: 800000000, // ₹80,00,000
    verificationStatus: 'verified',
  },
  {
    email: 'nayanthara@celebrityforme.dev',
    legalName: 'Nayanthara Kurian (Rowdy Pictures)',
    slug: 'nayanthara',
    displayName: 'Nayanthara',
    headline: 'Lady Superstar • Tamil, Telugu & Hindi Cinema',
    bio: 'Iconic South Indian film powerhouse and entrepreneur. Curated personal greetings, luxury brand endorsements, and exclusive private engagements.',
    categories: ['tollywood', 'cinema'],
    languages: ['ta', 'te', 'en'],
    shoutoutMinor: 20000000, // ₹2,00,000
    promoMinor: 90000000, // ₹9,00,000
    endorseMinor: 300000000, // ₹30,00,000
    eventMinor: 400000000, // ₹40,00,000
    verificationStatus: 'verified',
  },
];

const PENDING_TALENT: DemoTalentSeed = {
  email: 'vijay.deverakonda@celebrityforme.dev',
  legalName: 'Deverakonda Vijay Sai (VD Entertainment)',
  slug: 'vijay-deverakonda',
  displayName: 'Vijay Deverakonda',
  headline: 'Youth Icon • Arjun Reddy & Kushi Star',
  bio: 'Charismatic Telugu and pan-India actor known for bold storytelling and youth culture. Pending final KYC sign-off for public marketplace discovery.',
  categories: ['tollywood', 'cinema'],
  languages: ['te', 'hi', 'en'],
  shoutoutMinor: 9500000, // ₹95,000
  promoMinor: 45000000, // ₹4,50,000
  endorseMinor: 150000000, // ₹15,00,000
  eventMinor: 220000000, // ₹22,00,000
  verificationStatus: 'pending_review',
};

async function upsertUserWithRole(
  client: PoolClient,
  input: {
    email: string;
    name: string;
    passwordHash: string;
    roleCode: string;
  },
): Promise<string> {
  const email = input.email.toLowerCase();
  const userRes = await client.query<{ id: string }>(
    `INSERT INTO users (primary_email, email_verified_at, password_hash, name, account_status)
     VALUES ($1, now(), $2, $3, 'active')
     ON CONFLICT (primary_email) DO UPDATE
       SET name = EXCLUDED.name,
           email_verified_at = COALESCE(users.email_verified_at, now()),
           account_status = 'active'
     RETURNING id`,
    [email, input.passwordHash, input.name],
  );
  const userId = userRes.rows[0]!.id;

  await client.query(
    `INSERT INTO user_identities (user_id, provider, provider_subject, verified_at)
     VALUES ($1, 'email_password', $2, now())
     ON CONFLICT (provider, provider_subject) DO NOTHING`,
    [userId, email],
  );

  await client.query(
    `INSERT INTO user_roles (user_id, role_id, granted_by_user_id)
     SELECT $1, id, $1 FROM roles WHERE code = $2
     ON CONFLICT (user_id, role_id) DO NOTHING`,
    [userId, input.roleCode],
  );

  return userId;
}

async function seedTalentProfile(
  client: PoolClient,
  talent: DemoTalentSeed,
  passwordHash: string,
  categoryMap: Map<string, string>,
  languageMap: Map<string, string>,
  serviceMap: Map<string, string>,
): Promise<{
  userId: string;
  talentAccountId: string;
  talentProfileId: string;
  shoutoutOfferingId: string;
}> {
  const userId = await upsertUserWithRole(client, {
    email: talent.email,
    name: talent.displayName,
    passwordHash,
    roleCode: 'talent',
  });

  const existingAcct = await client.query<{ id: string; verification_status: string }>(
    `SELECT id, verification_status FROM talent_accounts WHERE user_id = $1`,
    [userId],
  );

  let talentAccountId: string;
  if (existingAcct.rows[0]) {
    talentAccountId = existingAcct.rows[0].id;
    // Preserve verified status if admin already approved pending talent during testing
    if (talent.verificationStatus === 'verified' && existingAcct.rows[0].verification_status !== 'verified') {
      await client.query(
        `UPDATE talent_accounts
         SET verification_status = 'verified', verified_at = COALESCE(verified_at, now())
         WHERE id = $1`,
        [talentAccountId],
      );
    }
  } else {
    const acctRes = await client.query<{ id: string }>(
      `INSERT INTO talent_accounts (user_id, legal_name, verification_status, verified_at)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [
        userId,
        talent.legalName,
        talent.verificationStatus,
        talent.verificationStatus === 'verified' ? new Date() : null,
      ],
    );
    talentAccountId = acctRes.rows[0]!.id;
  }

  const profileRes = await client.query<{ id: string }>(
    `INSERT INTO talent_profiles (
       talent_account_id, slug, display_name, headline, bio, is_primary, is_discoverable
     ) VALUES ($1, $2, $3, $4, $5, true, true)
     ON CONFLICT (slug) DO UPDATE
       SET display_name = EXCLUDED.display_name,
           headline = EXCLUDED.headline,
           bio = EXCLUDED.bio,
           is_discoverable = true
     RETURNING id`,
    [talentAccountId, talent.slug, talent.displayName, talent.headline, talent.bio],
  );
  const talentProfileId = profileRes.rows[0]!.id;

  // Link categories & languages
  for (const catSlug of talent.categories) {
    const catId = categoryMap.get(catSlug);
    if (catId) {
      await client.query(
        `INSERT INTO talent_profile_categories (talent_profile_id, category_id)
         VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [talentProfileId, catId],
      );
    }
  }

  for (const langCode of talent.languages) {
    const langId = languageMap.get(langCode);
    if (langId) {
      await client.query(
        `INSERT INTO talent_profile_languages (talent_profile_id, language_id)
         VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [talentProfileId, langId],
      );
    }
  }

  // Upsert all 4 canonical offerings with pricing tiers
  const offeringsSpec = [
    {
      code: 'personal_video_shoutout',
      description: `Personalized 10-minute interaction & video dedication with ${talent.displayName}.`,
      defaultDeliveryHours: 48,
      expressEnabled: true,
      expressDeliveryHours: 12,
      commercialEnabled: true,
      tiers: [
        { tierType: 'shoutout_personal_base', amountMinor: talent.shoutoutMinor },
        { tierType: 'shoutout_express_surcharge', amountMinor: 2500000 },
        { tierType: 'shoutout_commercial_base', amountMinor: talent.shoutoutMinor * 2 },
      ],
    },
    {
      code: 'social_media_promotion',
      description: `Verified social media collaboration & campaign reel with ${talent.displayName}.`,
      defaultDeliveryHours: 96,
      expressEnabled: false,
      expressDeliveryHours: null,
      commercialEnabled: true,
      tiers: [{ tierType: 'quote_starting_guide', amountMinor: talent.promoMinor }],
    },
    {
      code: 'brand_endorsement',
      description: `Multi-quarter brand ambassadorship & campaign mandate with ${talent.displayName}.`,
      defaultDeliveryHours: 168,
      expressEnabled: false,
      expressDeliveryHours: null,
      commercialEnabled: true,
      tiers: [{ tierType: 'quote_starting_guide', amountMinor: talent.endorseMinor }],
    },
    {
      code: 'live_appearance_event',
      description: `In-person VIP gala, keynote, or flagship launch appearance by ${talent.displayName}.`,
      defaultDeliveryHours: 240,
      expressEnabled: false,
      expressDeliveryHours: null,
      commercialEnabled: true,
      tiers: [{ tierType: 'quote_starting_guide', amountMinor: talent.eventMinor }],
    },
  ] as const;

  let shoutoutOfferingId = '';

  for (const spec of offeringsSpec) {
    const serviceId = serviceMap.get(spec.code);
    if (!serviceId) continue;

    const existingOff = await client.query<{ id: string }>(
      `SELECT id FROM talent_service_offerings
       WHERE talent_profile_id = $1 AND service_id = $2 AND deleted_at IS NULL`,
      [talentProfileId, serviceId],
    );

    let offeringId = existingOff.rows[0]?.id;
    if (!offeringId) {
      const insOff = await client.query<{ id: string }>(
        `INSERT INTO talent_service_offerings (
           talent_profile_id, service_id, is_enabled, description,
           default_delivery_hours, express_delivery_hours, express_enabled, commercial_license_enabled
         ) VALUES ($1, $2, true, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          talentProfileId,
          serviceId,
          spec.description,
          spec.defaultDeliveryHours,
          spec.expressDeliveryHours,
          spec.expressEnabled,
          spec.commercialEnabled,
        ],
      );
      offeringId = insOff.rows[0]!.id;
    }

    if (spec.code === 'personal_video_shoutout') {
      shoutoutOfferingId = offeringId;
    }

    for (const tier of spec.tiers) {
      await client.query(
        `INSERT INTO service_pricing_tiers (offering_id, tier_type, amount_minor, currency, is_active)
         VALUES ($1, $2, $3, 'INR', true)
         ON CONFLICT (offering_id, tier_type) DO UPDATE
           SET amount_minor = EXCLUDED.amount_minor, is_active = true`,
        [offeringId, tier.tierType, tier.amountMinor],
      );
    }
  }

  // Availability rules for 5 days/week (Mon-Fri: 1..5) if none seeded yet
  const rulesCountRes = await client.query<{ total: string }>(
    `SELECT COUNT(*)::text AS total FROM talent_availability_rules WHERE talent_profile_id = $1`,
    [talentProfileId],
  );
  if (Number(rulesCountRes.rows[0]?.total ?? '0') === 0) {
    for (const dayOfWeek of [1, 2, 3, 4, 5]) {
      await client.query(
        `INSERT INTO talent_availability_rules (
           talent_profile_id, day_of_week, start_time_local, end_time_local, timezone, is_active
         ) VALUES ($1, $2, '18:00:00'::time, '21:30:00'::time, 'Asia/Kolkata', true)`,
        [talentProfileId, dayOfWeek],
      );
    }
  }

  // Seed verification submission record if none exists for this account
  const verCountRes = await client.query<{ total: string }>(
    `SELECT COUNT(*)::text AS total FROM talent_verifications WHERE talent_account_id = $1`,
    [talentAccountId],
  );
  if (Number(verCountRes.rows[0]?.total ?? '0') === 0) {
    const verStatus = talent.verificationStatus === 'verified' ? 'approved' : 'submitted';
    await client.query(
      `INSERT INTO talent_verifications (
         talent_account_id, status, submitted_payload_json, document_asset_ids,
         review_notes, reviewed_at
       ) VALUES ($1, $2, $3::jsonb, '{}', $4, $5)`,
      [
        talentAccountId,
        verStatus,
        JSON.stringify({
          legalName: talent.legalName,
          stageName: talent.displayName,
          agencyMandate: `${talent.displayName} Official Management Desk`,
          panVerified: true,
        }),
        verStatus === 'approved' ? 'Verified during pilot marketplace onboarding' : null,
        verStatus === 'approved' ? new Date() : null,
      ],
    );
  }

  return {
    userId,
    talentAccountId,
    talentProfileId,
    shoutoutOfferingId,
  };
}

async function seedCompletedBookingWithLedgerAndReview(
  client: PoolClient,
  input: {
    bookingId: string;
    bookingReference: string;
    customerProfileId: string;
    customerUserId: string;
    talentProfileId: string;
    talentAccountId: string;
    offeringId: string;
    serviceId: string;
    amountMinor: number;
    recipientName: string;
    occasion: string;
    rating: number;
    reviewComment: string;
    ledgerAccounts: Map<string, string>;
  },
): Promise<void> {
  const existing = await client.query<{ id: string }>(
    `SELECT id FROM bookings WHERE id = $1`,
    [input.bookingId],
  );

  if (existing.rows.length === 0) {
    await client.query(
      `INSERT INTO bookings (
         id, booking_reference, customer_profile_id, talent_profile_id, talent_account_id,
         offering_id, service_id, service_code, booking_status, payout_eligibility_status,
         subtotal_amount_minor, platform_fee_minor, tax_amount_minor, total_amount_minor,
         currency, payment_confirmed_at, talent_responded_at, completed_at, created_by_user_id
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, 'personal_video_shoutout', 'completed', 'eligible',
         $8, 0, 0, $8,
         'INR', now() - interval '4 days', now() - interval '3 days', now() - interval '1 day', $9
       )`,
      [
        input.bookingId,
        input.bookingReference,
        input.customerProfileId,
        input.talentProfileId,
        input.talentAccountId,
        input.offeringId,
        input.serviceId,
        input.amountMinor,
        input.customerUserId,
      ],
    );

    await client.query(
      `INSERT INTO booking_shoutout_details (
         booking_id, recipient_name, occasion, message_context, license_type, delivery_deadline_hours
       ) VALUES ($1, $2, $3, $4, 'personal', 48)
       ON CONFLICT (booking_id) DO NOTHING`,
      [
        input.bookingId,
        input.recipientName,
        input.occasion,
        `Bespoke celebration message for ${input.recipientName}`,
      ],
    );

    await client.query(
      `INSERT INTO booking_status_history (
         booking_id, from_status, to_status, actor_user_id, actor_type, reason
       ) VALUES
         ($1, NULL, 'pending_payment', $2, 'customer', 'Demo booking created'),
         ($1, 'pending_payment', 'awaiting_talent_response', NULL, 'system', 'Mock payment captured'),
         ($1, 'awaiting_talent_response', 'accepted', NULL, 'talent', 'Talent accepted booking'),
         ($1, 'accepted', 'delivered', NULL, 'talent', 'Shoutout deliverable uploaded'),
         ($1, 'delivered', 'completed', $2, 'customer', 'Customer approved deliverable')`,
      [input.bookingId, input.customerUserId],
    );

    const paymentRes = await client.query<{ id: string }>(
      `INSERT INTO payments (
         booking_id, idempotency_key, provider_name, provider_order_id, provider_payment_id,
         status, amount_minor, captured_amount_minor, currency, captured_at
       ) VALUES (
         $1, $2, 'mock', $3, $4,
         'captured', $5, $5, 'INR', now() - interval '4 days'
       )
       RETURNING id`,
      [
        input.bookingId,
        `demo_pay_${input.bookingId}`,
        `order_demo_${input.bookingReference.toLowerCase()}`,
        `pay_demo_${input.bookingReference.toLowerCase()}`,
        input.amountMinor,
      ],
    );
    const paymentId = paymentRes.rows[0]!.id;

    const journalId = randomUUID();
    const clearingId = input.ledgerAccounts.get('customer_clearing')!;
    const payableId = input.ledgerAccounts.get('talent_payable')!;

    await client.query(
      `INSERT INTO financial_ledger_entries (
         journal_id, ledger_account_id, booking_id, payment_id, entry_type,
         debit_minor, credit_minor, currency, description
       ) VALUES
         ($1, $2, $3, $4, 'payment_capture', $5, 0, 'INR', $6),
         ($1, $7, $3, $4, 'talent_payable_accrual', 0, $5, 'INR', $8)`,
      [
        journalId,
        clearingId,
        input.bookingId,
        paymentId,
        input.amountMinor,
        `Demo escrow capture (${input.bookingReference})`,
        payableId,
        `Demo talent accrual (${input.bookingReference})`,
      ],
    );
  }

  await client.query(
    `INSERT INTO reviews (
       booking_id, customer_profile_id, talent_profile_id, rating, comment, is_public
     ) VALUES ($1, $2, $3, $4, $5, true)
     ON CONFLICT (booking_id) DO NOTHING`,
    [
      input.bookingId,
      input.customerProfileId,
      input.talentProfileId,
      input.rating,
      input.reviewComment,
    ],
  );
}

async function main(): Promise<void> {
  if (env.NODE_ENV !== 'development') {
    throw new Error('DEV ONLY: scripts/seed-demo-data.ts may only run when NODE_ENV=development');
  }

  const [talentHash, patronHash, adminHash] = await Promise.all([
    argon2.hash(DEMO_PASSWORD_TALENT, { type: argon2.argon2id }),
    argon2.hash(DEMO_PASSWORD_PATRON, { type: argon2.argon2id }),
    argon2.hash(DEMO_PASSWORD_ADMIN, { type: argon2.argon2id }),
  ]);

  await withTransaction(async (client) => {
    // 1. Canonical categories & languages
    for (const cat of CATEGORIES) {
      await client.query(
        `INSERT INTO categories (slug, name, is_active, sort_order)
         VALUES ($1, $2, true, $3)
         ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, is_active = true`,
        [cat.slug, cat.name, cat.sortOrder],
      );
    }

    for (const lang of LANGUAGES) {
      await client.query(
        `INSERT INTO languages (code, name, is_active)
         VALUES ($1, $2, true)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, is_active = true`,
        [lang.code, lang.name],
      );
    }

    const [catRows, langRows, svcRows, ledgerRows] = await Promise.all([
      client.query<{ id: string; slug: string }>('SELECT id, slug FROM categories'),
      client.query<{ id: string; code: string }>('SELECT id, code FROM languages'),
      client.query<{ id: string; code: string }>('SELECT id, code FROM services'),
      client.query<{ id: string; code: string }>('SELECT id, code FROM ledger_accounts'),
    ]);

    const categoryMap = new Map(catRows.rows.map((r) => [r.slug, r.id]));
    const languageMap = new Map(langRows.rows.map((r) => [r.code, r.id]));
    const serviceMap = new Map(svcRows.rows.map((r) => [r.code, r.id]));
    const ledgerMap = new Map(ledgerRows.rows.map((r) => [r.code, r.id]));

    // 2. Seed 8 verified talents
    const seededTalents = new Map<
      string,
      { userId: string; talentAccountId: string; talentProfileId: string; shoutoutOfferingId: string; shoutoutMinor: number }
    >();

    for (const talent of VERIFIED_TALENTS) {
      const ids = await seedTalentProfile(
        client,
        talent,
        talentHash,
        categoryMap,
        languageMap,
        serviceMap,
      );
      seededTalents.set(talent.slug, { ...ids, shoutoutMinor: talent.shoutoutMinor });
    }

    // 3. Seed 1 pending verification talent (Vijay Deverakonda)
    await seedTalentProfile(
      client,
      PENDING_TALENT,
      talentHash,
      categoryMap,
      languageMap,
      serviceMap,
    );

    // 4. Seed demo patron user + default customer profile
    const patronUserId = await upsertUserWithRole(client, {
      email: 'patron@celebrityforme.dev',
      name: 'Srinivas Rao',
      passwordHash: patronHash,
      roleCode: 'customer',
    });

    const existingCustProf = await client.query<{ id: string }>(
      `SELECT id FROM customer_profiles WHERE user_id = $1 AND deleted_at IS NULL LIMIT 1`,
      [patronUserId],
    );
    let customerProfileId = existingCustProf.rows[0]?.id;
    if (!customerProfileId) {
      const cpRes = await client.query<{ id: string }>(
        `INSERT INTO customer_profiles (user_id, profile_type, display_name, is_default)
         VALUES ($1, 'individual', 'Srinivas Rao', true)
         RETURNING id`,
        [patronUserId],
      );
      customerProfileId = cpRes.rows[0]!.id;
    }

    // 5. Seed 3 completed bookings with reviews & balanced ledger entries
    const shoutoutServiceId = serviceMap.get('personal_video_shoutout')!;
    const completedSeeds = [
      {
        bookingId: DETERMINISTIC_IDS.completedBookings[0],
        bookingReference: 'CFM-DEMO1001',
        slug: 'mahesh-babu',
        recipientName: 'Srinivas Rao',
        occasion: '60th Birthday Celebration',
        rating: 5,
        reviewComment:
          'Unforgettable 10-minute birthday blessing for my father. Exceeded every expectation!',
      },
      {
        bookingId: DETERMINISTIC_IDS.completedBookings[1],
        bookingReference: 'CFM-DEMO1002',
        slug: 'ar-rahman',
        recipientName: 'Ananya Sharma',
        occasion: 'Music Conservatory Graduation',
        rating: 5,
        reviewComment:
          'Deeply inspiring mentorship advice from the Maestro himself. Cherished forever.',
      },
      {
        bookingId: DETERMINISTIC_IDS.completedBookings[2],
        bookingReference: 'CFM-DEMO1003',
        slug: 'pv-sindhu',
        recipientName: 'Hyderabad Badminton Academy',
        occasion: 'Junior Nationals Send-off',
        rating: 5,
        reviewComment:
          'Energized our entire squad before the championship finals. Punctual and warm!',
      },
    ];

    for (const item of completedSeeds) {
      const t = seededTalents.get(item.slug)!;
      await seedCompletedBookingWithLedgerAndReview(client, {
        bookingId: item.bookingId,
        bookingReference: item.bookingReference,
        customerProfileId,
        customerUserId: patronUserId,
        talentProfileId: t.talentProfileId,
        talentAccountId: t.talentAccountId,
        offeringId: t.shoutoutOfferingId,
        serviceId: shoutoutServiceId,
        amountMinor: t.shoutoutMinor,
        recipientName: item.recipientName,
        occasion: item.occasion,
        rating: item.rating,
        reviewComment: item.reviewComment,
        ledgerAccounts: ledgerMap,
      });
    }

    // 6. Seed 1 disputed booking + 1 OPEN dispute
    const disputedTalent = seededTalents.get('keerthy-suresh')!;
    const existingDisputedBooking = await client.query<{ id: string }>(
      `SELECT id FROM bookings WHERE id = $1`,
      [DETERMINISTIC_IDS.disputedBooking],
    );

    if (existingDisputedBooking.rows.length === 0) {
      await client.query(
        `INSERT INTO bookings (
           id, booking_reference, customer_profile_id, talent_profile_id, talent_account_id,
           offering_id, service_id, service_code, booking_status, payout_eligibility_status,
           subtotal_amount_minor, platform_fee_minor, tax_amount_minor, total_amount_minor,
           currency, payment_confirmed_at, talent_responded_at, created_by_user_id
         ) VALUES (
           $1, 'CFM-DISP2025', $2, $3, $4,
           $5, $6, 'personal_video_shoutout', 'disputed', 'blocked_by_dispute',
           $7, 0, 0, $7,
           'INR', now() - interval '2 days', now() - interval '36 hours', $8
         )`,
        [
          DETERMINISTIC_IDS.disputedBooking,
          customerProfileId,
          disputedTalent.talentProfileId,
          disputedTalent.talentAccountId,
          disputedTalent.shoutoutOfferingId,
          shoutoutServiceId,
          disputedTalent.shoutoutMinor,
          patronUserId,
        ],
      );

      await client.query(
        `INSERT INTO booking_shoutout_details (
           booking_id, recipient_name, occasion, message_context, license_type, delivery_deadline_hours
         ) VALUES ($1, 'Arvind Menon', 'Anniversary', 'Pronunciation check requested in Malayalam & Telugu', 'personal', 48)
         ON CONFLICT (booking_id) DO NOTHING`,
        [DETERMINISTIC_IDS.disputedBooking],
      );

      await client.query(
        `INSERT INTO booking_status_history (
           booking_id, from_status, to_status, actor_user_id, actor_type, reason
         ) VALUES
           ($1, NULL, 'pending_payment', $2, 'customer', 'Demo booking created'),
           ($1, 'pending_payment', 'awaiting_talent_response', NULL, 'system', 'Mock payment captured'),
           ($1, 'awaiting_talent_response', 'accepted', NULL, 'talent', 'Talent accepted'),
           ($1, 'accepted', 'delivered', NULL, 'talent', 'Delivered recording'),
           ($1, 'delivered', 'disputed', $2, 'customer', 'Dispute opened (deliverable_mismatch)')`,
        [DETERMINISTIC_IDS.disputedBooking, patronUserId],
      );

      const dispPayRes = await client.query<{ id: string }>(
        `INSERT INTO payments (
           booking_id, idempotency_key, provider_name, provider_order_id, provider_payment_id,
           status, amount_minor, captured_amount_minor, currency, captured_at
         ) VALUES (
           $1, 'demo_pay_disp_2025', 'mock', 'order_demo_disp2025', 'pay_demo_disp2025',
           'captured', $2, $2, 'INR', now() - interval '2 days'
         )
         RETURNING id`,
        [DETERMINISTIC_IDS.disputedBooking, disputedTalent.shoutoutMinor],
      );
      const dispPayId = dispPayRes.rows[0]!.id;

      const dispJournalId = randomUUID();
      await client.query(
        `INSERT INTO financial_ledger_entries (
           journal_id, ledger_account_id, booking_id, payment_id, entry_type,
           debit_minor, credit_minor, currency, description
         ) VALUES
           ($1, $2, $3, $4, 'payment_capture', $5, 0, 'INR', 'Demo dispute escrow capture (CFM-DISP2025)'),
           ($1, $6, $3, $4, 'talent_payable_accrual', 0, $5, 'INR', 'Demo dispute talent accrual (CFM-DISP2025)')`,
        [
          dispJournalId,
          ledgerMap.get('customer_clearing')!,
          DETERMINISTIC_IDS.disputedBooking,
          dispPayId,
          disputedTalent.shoutoutMinor,
          ledgerMap.get('talent_payable')!,
        ],
      );

      await client.query(
        `INSERT INTO disputes (
           id, booking_id, opened_by_user_id, opened_by_side, reason_code, description, status
         ) VALUES (
           $1, $2, $3, 'customer', 'deliverable_mismatch',
           'Patron requested a specific Malayalam greeting name pronunciation that was missed in the delivered take.',
           'open'
         )
         ON CONFLICT (id) DO NOTHING`,
        [DETERMINISTIC_IDS.openDispute, DETERMINISTIC_IDS.disputedBooking, patronUserId],
      );
    }

    // 7. Seed 1 delegated talent manager assigned to Mahesh Babu (manager@celebrityforme.dev)
    const managerHash = await argon2.hash(DEMO_PASSWORD_MANAGER, { type: argon2.argon2id });
    const managerUserId = await upsertUserWithRole(client, {
      email: 'manager@celebrityforme.dev',
      name: 'GMB Talent Coordinator',
      passwordHash: managerHash,
      roleCode: 'talent_manager',
    });

    const maheshSeeded = seededTalents.get('mahesh-babu');
    if (maheshSeeded) {
      const tmRow = await client.query<{ id: string }>(
        `INSERT INTO talent_managers (
           talent_account_id, talent_profile_id, manager_user_id, status, authorized_by_user_id
         ) VALUES ($1, $2, $3, 'active', $4)
         ON CONFLICT (talent_account_id, manager_user_id) DO UPDATE
         SET talent_profile_id = EXCLUDED.talent_profile_id,
             status = 'active',
             authorized_by_user_id = EXCLUDED.authorized_by_user_id,
             revoked_at = NULL
         RETURNING id`,
        [
          maheshSeeded.talentAccountId,
          maheshSeeded.talentProfileId,
          managerUserId,
          maheshSeeded.userId,
        ],
      );
      const talentManagerId = tmRow.rows[0]!.id;
      await client.query(`DELETE FROM manager_permissions WHERE talent_manager_id = $1`, [
        talentManagerId,
      ]);
      const permRows = await client.query<{ id: string }>(
        `SELECT id FROM permissions WHERE code = ANY($1::text[])`,
        [
          [
            'booking:read_own_scoped',
            'booking:communicate',
            'booking:accept_reject',
            'booking:upload_deliverable',
            'talent_availability:manage',
            'talent_profile:update_permitted',
            'talent_offering:manage',
          ],
        ],
      );
      for (const perm of permRows.rows) {
        await client.query(
          `INSERT INTO manager_permissions (talent_manager_id, permission_id) VALUES ($1, $2)`,
          [talentManagerId, perm.id],
        );
      }
    }

    // 8. Seed 1 admin user (admin@celebrityforme.dev, email+password only; TOTP deferred)
    const adminUserId = await upsertUserWithRole(client, {
      email: 'admin@celebrityforme.dev',
      name: 'CelebrityForMe Super Admin',
      passwordHash: adminHash,
      roleCode: 'super_admin',
    });

    await client.query(
      `UPDATE users
       SET totp_secret_ciphertext = NULL,
           totp_secret_iv = NULL,
           totp_secret_auth_tag = NULL,
           totp_enabled_at = NULL
       WHERE id = $1`,
      [adminUserId],
    );

    await client.query(
      `INSERT INTO admin_accounts (user_id, display_name, is_active)
       VALUES ($1, 'CelebrityForMe Super Admin', true)
       ON CONFLICT (user_id) DO UPDATE SET is_active = true`,
      [adminUserId],
    );
  });

  console.log('DEV ONLY demo data seeded cleanly:');
  console.log('  - 8 verified talents: mahesh-babu, keerthy-suresh, ar-rahman, pv-sindhu, technical-guruji, kriti-sanon, rohit-sharma, nayanthara');
  console.log('  - 1 pending verification talent: vijay-deverakonda');
  console.log('  - 3 completed bookings with reviews & ledger entries: CFM-DEMO1001, CFM-DEMO1002, CFM-DEMO1003');
  console.log('  - 1 open dispute: CFM-DISP2025 (disputeId:', DETERMINISTIC_IDS.openDispute, ')');
  console.log('  - Demo Patron:  patron@celebrityforme.dev /', DEMO_PASSWORD_PATRON);
  console.log('  - Demo Talent:  mahesh.babu@celebrityforme.dev /', DEMO_PASSWORD_TALENT);
  console.log('  - Demo Manager: manager@celebrityforme.dev /', DEMO_PASSWORD_MANAGER);
  console.log('  - Demo Admin:   admin@celebrityforme.dev /', DEMO_PASSWORD_ADMIN);
}

main()
  .catch((err: unknown) => {
    console.error('Demo seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
