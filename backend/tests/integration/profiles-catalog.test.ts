import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { closePool, pool } from '../../src/config/database.js';

async function registerAndLogin(prefix: string): Promise<{
  email: string;
  accessToken: string;
  userId: string;
}> {
  const email = `${prefix}-${randomUUID()}@example.com`;
  const password = 'Password123!';
  const reg = await request(app)
    .post('/api/v1/auth/register')
    .send({ email, password, name: prefix });
  expect(reg.status).toBe(201);

  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password });
  expect(login.status).toBe(200);

  return {
    email,
    accessToken: login.body.data.accessToken as string,
    userId: reg.body.data.user.id as string,
  };
}

describe('Phase 5A: Customer Profiles, Talent, Managers, Catalog & Discovery', () => {
  afterAll(async () => {
    await closePool();
  });

  it('Customer profile CRUD & ownership isolation (Customer A vs Customer B)', async () => {
    const custA = await registerAndLogin('cust-a');
    const custB = await registerAndLogin('cust-b');

    const createInd = await request(app)
      .post('/api/v1/customer-profiles')
      .set('Authorization', `Bearer ${custA.accessToken}`)
      .send({ profileType: 'individual', displayName: 'Fan Profile', isDefault: true });
    expect(createInd.status).toBe(201);
    const profileId = createInd.body.data.profile.id as string;

    const createAgency = await request(app)
      .post('/api/v1/customer-profiles')
      .set('Authorization', `Bearer ${custA.accessToken}`)
      .send({
        profileType: 'agency',
        displayName: 'Star Agency',
        organizationName: 'Star Talent Agency Pvt Ltd',
      });
    expect(createAgency.status).toBe(201);

    const listA = await request(app)
      .get('/api/v1/customer-profiles')
      .set('Authorization', `Bearer ${custA.accessToken}`);
    expect(listA.status).toBe(200);
    expect(listA.body.data.profiles).toHaveLength(2);

    // Customer B cannot read, update, or delete Customer A's profile
    const readByB = await request(app)
      .get(`/api/v1/customer-profiles/${profileId}`)
      .set('Authorization', `Bearer ${custB.accessToken}`);
    expect(readByB.status).toBe(403);

    const patchByB = await request(app)
      .patch(`/api/v1/customer-profiles/${profileId}`)
      .set('Authorization', `Bearer ${custB.accessToken}`)
      .send({ displayName: 'Hijacked' });
    expect(patchByB.status).toBe(403);

    const deleteByB = await request(app)
      .delete(`/api/v1/customer-profiles/${profileId}`)
      .set('Authorization', `Bearer ${custB.accessToken}`);
    expect(deleteByB.status).toBe(403);

    // Customer A updates & soft-deletes own profile
    const patchByA = await request(app)
      .patch(`/api/v1/customer-profiles/${profileId}`)
      .set('Authorization', `Bearer ${custA.accessToken}`)
      .send({ displayName: 'Fan Profile Updated' });
    expect(patchByA.status).toBe(200);
    expect(patchByA.body.data.profile.displayName).toBe('Fan Profile Updated');

    const deleteByA = await request(app)
      .delete(`/api/v1/customer-profiles/${profileId}`)
      .set('Authorization', `Bearer ${custA.accessToken}`);
    expect(deleteByA.status).toBe(200);

    const listAfterDelete = await request(app)
      .get('/api/v1/customer-profiles')
      .set('Authorization', `Bearer ${custA.accessToken}`);
    expect(listAfterDelete.body.data.profiles).toHaveLength(1);
  });

  it('Talent primary profile enforcement (API atomic switch + DB unique index rejects second primary)', async () => {
    const talent = await registerAndLogin('talent-primary');

    const acctRes = await request(app)
      .post('/api/v1/talent/account')
      .set('Authorization', `Bearer ${talent.accessToken}`)
      .send({ legalName: 'Primary Test Legal Name' });
    expect(acctRes.status).toBe(201);
    const talentAccountId = acctRes.body.data.account.id as string;

    const p1 = await request(app)
      .post('/api/v1/talent/profiles')
      .set('Authorization', `Bearer ${talent.accessToken}`)
      .send({ displayName: 'Persona One', isPrimary: true });
    expect(p1.status).toBe(201);
    const p1Id = p1.body.data.profile.id as string;

    // Creating a second primary via API atomically un-marks Persona One
    const p2 = await request(app)
      .post('/api/v1/talent/profiles')
      .set('Authorization', `Bearer ${talent.accessToken}`)
      .send({ displayName: 'Persona Two', isPrimary: true });
    expect(p2.status).toBe(201);
    const p2Id = p2.body.data.profile.id as string;

    const dbCheck = await pool.query<{ id: string; is_primary: boolean }>(
      `SELECT id, is_primary FROM talent_profiles WHERE talent_account_id = $1 AND deleted_at IS NULL`,
      [talentAccountId],
    );
    const primaries = dbCheck.rows.filter((r) => r.is_primary);
    expect(primaries).toHaveLength(1);
    expect(primaries[0]?.id).toBe(p2Id);
    expect(dbCheck.rows.find((r) => r.id === p1Id)?.is_primary).toBe(false);

    // Direct DB insert of a second primary MUST fail with 23505 (partial unique index)
    await expect(
      pool.query(
        `INSERT INTO talent_profiles (talent_account_id, slug, display_name, is_primary)
         VALUES ($1, $2, 'Illegal Second Primary', true)`,
        [talentAccountId, `illegal-${randomUUID()}`],
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('Manager lockout: rejects payout:bank_manage and permits delegated profile/offering updates', async () => {
    const owner = await registerAndLogin('talent-owner');
    const manager = await registerAndLogin('talent-mgr');

    await request(app)
      .post('/api/v1/talent/account')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ legalName: 'Owner Legal' });

    const profRes = await request(app)
      .post('/api/v1/talent/profiles')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ displayName: 'Star Performer', isPrimary: true });
    const profileId = profRes.body.data.profile.id as string;

    // Granting payout:bank_manage MUST fail with 403
    const forbiddenMgr = await request(app)
      .post('/api/v1/talent/managers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        email: manager.email,
        permissions: ['booking:read_own_scoped', 'payout:bank_manage'],
      });
    expect(forbiddenMgr.status).toBe(403);
    expect(forbiddenMgr.body.error.code).toBe('AUTH_FORBIDDEN');

    // Granting permitted permissions succeeds
    const okMgr = await request(app)
      .post('/api/v1/talent/managers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        email: manager.email,
        talentProfileId: profileId,
        permissions: ['talent_profile:update_permitted', 'talent_offering:manage'],
      });
    expect(okMgr.status).toBe(201);

    // Manager can update permitted profile bio
    const mgrPatch = await request(app)
      .patch(`/api/v1/talent/profiles/${profileId}`)
      .set('Authorization', `Bearer ${manager.accessToken}`)
      .send({ bio: 'Updated by authorized manager' });
    expect(mgrPatch.status).toBe(200);
    expect(mgrPatch.body.data.profile.bio).toBe('Updated by authorized manager');

    // Manager CANNOT change isPrimary
    const mgrPrimary = await request(app)
      .patch(`/api/v1/talent/profiles/${profileId}`)
      .set('Authorization', `Bearer ${manager.accessToken}`)
      .send({ isPrimary: false });
    expect(mgrPrimary.status).toBe(403);
  });

  it('Catalog & Discovery filtering: only verified talents appear; offerings and public availability work', async () => {
    const servicesRes = await request(app).get('/api/v1/services');
    expect(servicesRes.status).toBe(200);
    expect(servicesRes.body.data.services).toHaveLength(4);

    // Create unverified talent
    const unverified = await registerAndLogin('unverified-talent');
    await request(app)
      .post('/api/v1/talent/account')
      .set('Authorization', `Bearer ${unverified.accessToken}`)
      .send({ legalName: 'Unverified Legal' });
    const unverifiedSlug = `unverified-${randomUUID().slice(0, 8)}`;
    const unverifiedProf = await request(app)
      .post('/api/v1/talent/profiles')
      .set('Authorization', `Bearer ${unverified.accessToken}`)
      .send({ slug: unverifiedSlug, displayName: 'Hidden Unverified Star', isPrimary: true });
    expect(unverifiedProf.status).toBe(201);
    const unverifiedProfId = unverifiedProf.body.data.profile.id as string;

    // Create verified talent (marked verified in test DB per §5A.6)
    const verified = await registerAndLogin('verified-talent');
    const vAcct = await request(app)
      .post('/api/v1/talent/account')
      .set('Authorization', `Bearer ${verified.accessToken}`)
      .send({ legalName: 'Verified Legal' });
    await pool.query(
      `UPDATE talent_accounts SET verification_status = 'verified', verified_at = now() WHERE id = $1`,
      [vAcct.body.data.account.id],
    );
    const verifiedSlug = `verified-${randomUUID().slice(0, 8)}`;
    const verifiedProf = await request(app)
      .post('/api/v1/talent/profiles')
      .set('Authorization', `Bearer ${verified.accessToken}`)
      .send({ slug: verifiedSlug, displayName: 'Visible Verified Star', isPrimary: true });
    const verifiedProfId = verifiedProf.body.data.profile.id as string;

    // Configure Shoutout offering (₹5,000 = 500000 paise) & Live Event (₹1,00,000 = 10000000 paise)
    const shoutoutRes = await request(app)
      .post(`/api/v1/talent/profiles/${verifiedProfId}/offerings`)
      .set('Authorization', `Bearer ${verified.accessToken}`)
      .send({
        serviceCode: 'personal_video_shoutout',
        defaultDeliveryHours: 48,
        expressEnabled: true,
        expressDeliveryHours: 12,
        pricingTiers: [
          { tierType: 'shoutout_personal_base', amountMinor: 500000, currency: 'INR' },
          { tierType: 'shoutout_express_surcharge', amountMinor: 200000, currency: 'INR' },
        ],
      });
    expect(shoutoutRes.status).toBe(201);

    const eventRes = await request(app)
      .post(`/api/v1/talent/profiles/${verifiedProfId}/offerings`)
      .set('Authorization', `Bearer ${verified.accessToken}`)
      .send({
        serviceCode: 'live_appearance_event',
        pricingTiers: [{ tierType: 'quote_starting_guide', amountMinor: 10000000, currency: 'INR' }],
      });
    expect(eventRes.status).toBe(201);

    // Configure availability rules and block
    const ruleRes = await request(app)
      .post(`/api/v1/talent/profiles/${verifiedProfId}/availability/rules`)
      .set('Authorization', `Bearer ${verified.accessToken}`)
      .send({
        dayOfWeek: 1,
        startTimeLocal: '10:00',
        endTimeLocal: '18:00',
        timezone: 'Asia/Kolkata',
      });
    expect(ruleRes.status).toBe(201);

    const futureStart = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 26 * 60 * 60 * 1000).toISOString();
    const blockRes = await request(app)
      .post(`/api/v1/talent/profiles/${verifiedProfId}/availability/blocks`)
      .set('Authorization', `Bearer ${verified.accessToken}`)
      .send({ startAt: futureStart, endAt: futureEnd, reason: 'Private shoot' });
    expect(blockRes.status).toBe(201);

    // Discovery list includes verified, excludes unverified
    const listVerified = await request(app).get(`/api/v1/discovery/talents?q=${verifiedSlug.slice(0, 8)}`);
    expect(listVerified.status).toBe(200);
    const slugs = (listVerified.body.data as Array<{ slug: string }>).map((p) => p.slug);
    expect(slugs).toContain(verifiedSlug);
    expect(slugs).not.toContain(unverifiedSlug);

    // Unverified slug & availability return 404
    const hiddenDetail = await request(app).get(`/api/v1/discovery/talents/${unverifiedSlug}`);
    expect(hiddenDetail.status).toBe(404);
    const hiddenAvail = await request(app).get(
      `/api/v1/discovery/talents/${unverifiedProfId}/availability`,
    );
    expect(hiddenAvail.status).toBe(404);

    // Verified slug & availability return public data (omitting private block reason)
    const publicDetail = await request(app).get(`/api/v1/discovery/talents/${verifiedSlug}`);
    expect(publicDetail.status).toBe(200);
    expect(publicDetail.body.data.profile.offerings).toHaveLength(2);

    const publicAvail = await request(app).get(
      `/api/v1/discovery/talents/${verifiedProfId}/availability`,
    );
    expect(publicAvail.status).toBe(200);
    expect(publicAvail.body.data.rules).toHaveLength(1);
    expect(publicAvail.body.data.blocks).toHaveLength(1);
    expect(publicAvail.body.data.blocks[0].reason).toBeUndefined();
  });
});
