import { describe, expect, it } from 'vitest';
import { getOpenApiSpec } from '../../src/shared/openapi.js';

describe('OpenAPI 3.1 Specification Generator', () => {
  it('generates valid OpenAPI 3.1.0 document covering all backend modules and bearerAuth', () => {
    const spec = getOpenApiSpec();

    expect(spec.openapi).toBe('3.1.0');
    expect(spec.info.title).toBe('CelebrityForMe Backend API');
    expect(spec.components?.securitySchemes).toHaveProperty('bearerAuth');

    const paths = spec.paths ?? {};
    const expectedPaths = [
      '/api/v1/health/live',
      '/api/v1/health/ready',
      '/api/v1/openapi.json',
      '/api/v1/auth/register',
      '/api/v1/auth/login',
      '/api/v1/auth/token/refresh',
      '/api/v1/auth/logout',
      '/api/v1/auth/logout-all',
      '/api/v1/auth/otp/request',
      '/api/v1/auth/otp/verify',
      '/api/v1/auth/password/reset',
      '/api/v1/auth/sessions',
      '/api/v1/auth/sessions/{sessionId}',
      '/api/v1/users/me',
      '/api/v1/customer-profiles',
      '/api/v1/customer-profiles/{profileId}',
      '/api/v1/talent/account',
      '/api/v1/talent/verifications',
      '/api/v1/talent/profiles',
      '/api/v1/talent/profiles/{id}',
      '/api/v1/talent/managers',
      '/api/v1/talent/managers/{managerId}',
      '/api/v1/talent/payout-bank-accounts',
      '/api/v1/talent/payout-bank-accounts/{id}/primary',
      '/api/v1/services',
      '/api/v1/talent/profiles/{id}/offerings',
      '/api/v1/talent/profiles/{id}/availability/rules',
      '/api/v1/talent/profiles/{id}/availability/blocks',
      '/api/v1/discovery/talents',
      '/api/v1/discovery/talents/{slug}',
      '/api/v1/discovery/talents/{id}/availability',
      '/api/v1/quotes',
      '/api/v1/quotes/{id}',
      '/api/v1/quotes/{id}/revisions',
      '/api/v1/quotes/{id}/accept',
      '/api/v1/quotes/{id}/decline',
      '/api/v1/bookings',
      '/api/v1/bookings/{id}',
      '/api/v1/bookings/{id}/accept',
      '/api/v1/bookings/{id}/reject',
      '/api/v1/bookings/{id}/cancel',
      '/api/v1/bookings/{id}/deliver',
      '/api/v1/bookings/{id}/inspect/approve',
      '/api/v1/bookings/{id}/inspect/reject',
      '/api/v1/bookings/{id}/event-details',
      '/api/v1/bookings/{id}/change-orders',
      '/api/v1/bookings/{id}/change-orders/{changeOrderId}/respond',
      '/api/v1/bookings/{id}/disputes',
      '/api/v1/bookings/{id}/reviews',
      '/api/v1/payments/initiate',
      '/api/v1/notifications',
      '/api/v1/notifications/{id}/read',
      '/api/v1/media/upload-init',
      '/api/v1/media/{id}/upload',
      '/api/v1/media/{id}/complete',
      '/api/v1/media/{id}/download',
      '/api/v1/webhooks/payments/{provider}',
      '/api/v1/admin/audit-logs',
      '/api/v1/admin/accounts',
      '/api/v1/admin/ledger',
      '/api/v1/admin/verifications',
      '/api/v1/admin/verifications/{id}/decision',
      '/api/v1/admin/disputes/{id}/resolve',
      '/api/v1/admin/config/{key}',
    ];

    for (const p of expectedPaths) {
      expect(paths).toHaveProperty(p);
    }

    // Protected endpoint carries bearerAuth requirement; public discovery does not
    expect(paths['/api/v1/bookings']?.post?.security).toEqual([{ bearerAuth: [] }]);
    expect(paths['/api/v1/discovery/talents']?.get?.security).toBeUndefined();
  });
});
