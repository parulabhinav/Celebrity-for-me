import {
  OpenAPIRegistry,
  OpenApiGeneratorV31,
  extendZodWithOpenApi,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  ledgerQuerySchema,
  paginationQuerySchema,
  updateConfigSchema,
  verificationDecisionSchema,
  verificationsQuerySchema,
} from '../modules/admin/admin.validation.js';
import {
  loginSchema,
  logoutSchema,
  otpRequestSchema,
  otpVerifySchema,
  passwordResetCompleteSchema,
  passwordResetRequestOtpSchema,
  passwordResetSchema,
  passwordResetVerifyOtpSchema,
  refreshSchema,
  registerCompleteSchema,
  registerRequestOtpSchema,
  registerSchema,
  registerVerifyOtpSchema,
} from '../modules/auth/auth.validation.js';
import {
  bookingReasonSchema,
  createBookingSchema,
  createChangeOrderSchema,
  deliverBookingSchema,
  inspectDecisionSchema,
  respondChangeOrderSchema,
  updateEventDetailsSchema,
} from '../modules/bookings/bookings.validation.js';
import {
  createAvailabilityBlockSchema,
  createAvailabilityRuleSchema,
  discoveryQuerySchema,
  upsertOfferingSchema,
} from '../modules/catalog/catalog.validation.js';
import {
  createCustomerProfileSchema,
  updateCustomerProfileSchema,
} from '../modules/customer-profiles/customerProfiles.validation.js';
import { openDisputeSchema, resolveDisputeSchema } from '../modules/disputes/disputes.validation.js';
import { uploadCompleteSchema, uploadInitSchema } from '../modules/media/media.validation.js';
import { listNotificationsQuerySchema } from '../modules/notifications/notifications.validation.js';
import { initiatePaymentSchema } from '../modules/payments/payments.validation.js';
import { createBankAccountSchema } from '../modules/payouts/payoutBankAccounts.validation.js';
import {
  createQuoteRequestSchema,
  createQuoteRevisionSchema,
  quoteActionSchema,
} from '../modules/quotes/quotes.validation.js';
import { createReviewSchema } from '../modules/reviews/reviews.validation.js';
import { inviteManagerSchema } from '../modules/talent-managers/talentManagers.validation.js';
import {
  createTalentProfileSchema,
  initTalentAccountSchema,
  submitTalentVerificationSchema,
  updateTalentProfileSchema,
} from '../modules/talent/talent.validation.js';
import { updateMeSchema } from '../modules/users/users.validation.js';

extendZodWithOpenApi(z);

type OpenApiDocument = ReturnType<OpenApiGeneratorV31['generateDocument']>;

let cachedSpec: OpenApiDocument | null = null;

function createSuccessSchema(name: string, dataSchema: z.ZodTypeAny) {
  return z
    .object({
      success: z.literal(true),
      data: dataSchema,
      meta: z.object({
        timestamp: z.string().datetime(),
        requestId: z.string(),
        pagination: z
          .object({
            page: z.number().int(),
            limit: z.number().int(),
            totalItems: z.number().int(),
            totalPages: z.number().int(),
          })
          .optional(),
      }),
    })
    .openapi(name);
}

/**
 * Generates and caches the OpenAPI 3.1.0 specification from registered Zod schemas
 * and explicit route contracts for every Phase 3–7 backend endpoint.
 */
export function getOpenApiSpec(): OpenApiDocument {
  if (cachedSpec) {
    return cachedSpec;
  }

  const registry = new OpenAPIRegistry();

  registry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
    description: 'Access token obtained from /api/v1/auth/login or /api/v1/auth/token/refresh',
  });

  const errorEnvelopeSchema = registry.register(
    'ErrorEnvelope',
    z.object({
      success: z.literal(false),
      error: z.object({
        code: z.string(),
        message: z.string(),
        details: z.unknown().optional(),
        requestId: z.string().optional(),
      }),
    }),
  );

  const genericSuccessSchema = registry.register(
    'GenericSuccessEnvelope',
    createSuccessSchema('GenericSuccessEnvelopeData', z.record(z.unknown())),
  );

  const uuidParam = (name: string, description: string) =>
    z.object({
      [name]: z.string().uuid().openapi({ description }),
    });

  const stdErrors = {
    400: {
      description: 'Validation error',
      content: { 'application/json': { schema: errorEnvelopeSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: errorEnvelopeSchema } },
    },
    403: {
      description: 'Forbidden',
      content: { 'application/json': { schema: errorEnvelopeSchema } },
    },
    404: {
      description: 'Resource not found',
      content: { 'application/json': { schema: errorEnvelopeSchema } },
    },
  };

  const jsonBody = (schema: z.ZodTypeAny, required = true) => ({
    required,
    content: {
      'application/json': { schema },
    },
  });

  const okJson = (description: string, schema: z.ZodTypeAny = genericSuccessSchema) => ({
    description,
    content: {
      'application/json': { schema },
    },
  });

  // Register named component schemas so frontend codegen emits clean types
  registry.register('RegisterRequest', registerSchema);
  registry.register('RegisterRequestOtpRequest', registerRequestOtpSchema);
  registry.register('RegisterVerifyOtpRequest', registerVerifyOtpSchema);
  registry.register('RegisterCompleteRequest', registerCompleteSchema);
  registry.register('LoginRequest', loginSchema);
  registry.register('RefreshTokenRequest', refreshSchema);
  registry.register('LogoutRequest', logoutSchema);
  registry.register('OtpRequest', otpRequestSchema);
  registry.register('OtpVerifyRequest', otpVerifySchema);
  registry.register('PasswordResetRequest', passwordResetSchema);
  registry.register('PasswordResetRequestOtpRequest', passwordResetRequestOtpSchema);
  registry.register('PasswordResetVerifyOtpRequest', passwordResetVerifyOtpSchema);
  registry.register('PasswordResetCompleteRequest', passwordResetCompleteSchema);
  registry.register('UpdateMeRequest', updateMeSchema);
  registry.register('CreateCustomerProfileRequest', createCustomerProfileSchema);
  registry.register('UpdateCustomerProfileRequest', updateCustomerProfileSchema);
  registry.register('InitTalentAccountRequest', initTalentAccountSchema);
  registry.register('SubmitTalentVerificationRequest', submitTalentVerificationSchema);
  registry.register('CreateTalentProfileRequest', createTalentProfileSchema);
  registry.register('UpdateTalentProfileRequest', updateTalentProfileSchema);
  registry.register('InviteManagerRequest', inviteManagerSchema);
  registry.register('UpsertOfferingRequest', upsertOfferingSchema);
  registry.register('CreateQuoteRequest', createQuoteRequestSchema);
  registry.register('CreateQuoteRevisionRequest', createQuoteRevisionSchema);
  registry.register('CreateBookingRequest', createBookingSchema);
  registry.register('DeliverBookingRequest', deliverBookingSchema);
  registry.register('UpdateEventDetailsRequest', updateEventDetailsSchema);
  registry.register('CreateChangeOrderRequest', createChangeOrderSchema);
  registry.register('RespondChangeOrderRequest', respondChangeOrderSchema);
  registry.register('MediaUploadInitRequest', uploadInitSchema);
  registry.register('OpenDisputeRequest', openDisputeSchema);
  registry.register('ResolveDisputeRequest', resolveDisputeSchema);
  registry.register('CreateReviewRequest', createReviewSchema);
  registry.register('VerificationDecisionRequest', verificationDecisionSchema);
  registry.register('UpdateConfigRequest', updateConfigSchema);
  registry.register('CreateBankAccountRequest', createBankAccountSchema);
  registry.register('InitiatePaymentRequest', initiatePaymentSchema);

  const bearerSecurity = [{ bearerAuth: [] }];

  // ---------------------------------------------------------------------------
  // System / Health
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'get',
    path: '/api/v1/health/live',
    tags: ['System'],
    summary: 'Liveness probe',
    responses: { 200: okJson('API process is alive') },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/health/ready',
    tags: ['System'],
    summary: 'Readiness probe (PostgreSQL connectivity)',
    responses: {
      200: okJson('API and database are ready'),
      503: {
        description: 'Database connectivity check failed',
        content: { 'application/json': { schema: errorEnvelopeSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/openapi.json',
    tags: ['System'],
    summary: 'OpenAPI 3.1 JSON specification',
    responses: {
      200: {
        description: 'OpenAPI 3.1 document',
        content: { 'application/json': { schema: z.record(z.unknown()) } },
      },
    },
  });

  // ---------------------------------------------------------------------------
  // Auth
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/register',
    tags: ['Auth'],
    summary: 'Register a new user account',
    request: { body: jsonBody(registerSchema) },
    responses: { 201: okJson('User registered'), 400: stdErrors[400], 409: { description: 'Email conflict', content: { 'application/json': { schema: errorEnvelopeSchema } } } },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/register/request-otp',
    tags: ['Auth'],
    summary: 'Step 1 of registration: request a 6-digit email verification OTP',
    request: { body: jsonBody(registerRequestOtpSchema) },
    responses: { 200: okJson('Registration OTP issued'), 400: stdErrors[400], 409: { description: 'Email conflict', content: { 'application/json': { schema: errorEnvelopeSchema } } } },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/register/verify-otp',
    tags: ['Auth'],
    summary: 'Step 2 of registration: verify email OTP and return registrationToken',
    request: { body: jsonBody(registerVerifyOtpSchema) },
    responses: { 200: okJson('Registration OTP verified'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/register/complete',
    tags: ['Auth'],
    summary: 'Step 3 of registration: set password and create verified account',
    request: { body: jsonBody(registerCompleteSchema) },
    responses: { 201: okJson('Verified account registered'), 400: stdErrors[400], 401: stdErrors[401], 409: { description: 'Email conflict', content: { 'application/json': { schema: errorEnvelopeSchema } } } },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/login',
    tags: ['Auth'],
    summary: 'Login with email, password, and optional admin TOTP code',
    request: { body: jsonBody(loginSchema) },
    responses: { 200: okJson('Authenticated tokens'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/token/refresh',
    tags: ['Auth'],
    summary: 'Rotate refresh token and issue new access/refresh pair',
    request: { body: jsonBody(refreshSchema) },
    responses: { 200: okJson('Rotated tokens'), 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/logout',
    tags: ['Auth'],
    summary: 'Revoke current session',
    security: bearerSecurity,
    request: { body: jsonBody(logoutSchema) },
    responses: { 200: okJson('Logged out'), 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/logout-all',
    tags: ['Auth'],
    summary: 'Revoke all active sessions for current user',
    security: bearerSecurity,
    responses: { 200: okJson('All sessions revoked'), 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/otp/request',
    tags: ['Auth'],
    summary: 'Request an email OTP challenge',
    request: { body: jsonBody(otpRequestSchema) },
    responses: { 200: okJson('OTP issued'), 400: stdErrors[400] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/otp/verify',
    tags: ['Auth'],
    summary: 'Verify an email OTP challenge',
    request: { body: jsonBody(otpVerifySchema) },
    responses: { 200: okJson('OTP verified'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/password/reset',
    tags: ['Auth'],
    summary: 'Complete password reset using verified resetToken',
    request: { body: jsonBody(passwordResetSchema) },
    responses: { 200: okJson('Password reset completed'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/password-reset/request-otp',
    tags: ['Auth'],
    summary: 'Step 1 of password reset: request a 6-digit email OTP',
    request: { body: jsonBody(passwordResetRequestOtpSchema) },
    responses: { 200: okJson('Password reset OTP issued'), 400: stdErrors[400] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/password-reset/verify-otp',
    tags: ['Auth'],
    summary: 'Step 2 of password reset: verify OTP and return resetToken',
    request: { body: jsonBody(passwordResetVerifyOtpSchema) },
    responses: { 200: okJson('Password reset OTP verified'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/password-reset/complete',
    tags: ['Auth'],
    summary: 'Step 3 of password reset: update password using verified resetToken',
    request: { body: jsonBody(passwordResetCompleteSchema) },
    responses: { 200: okJson('Password reset completed'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/auth/sessions',
    tags: ['Auth'],
    summary: 'List active sessions for current user',
    security: bearerSecurity,
    responses: { 200: okJson('Active sessions'), 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/auth/sessions/{sessionId}',
    tags: ['Auth'],
    summary: 'Revoke a specific device session',
    security: bearerSecurity,
    request: { params: uuidParam('sessionId', 'Session ID') },
    responses: { 200: okJson('Session revoked'), 401: stdErrors[401], 404: stdErrors[404] },
  });

  // ---------------------------------------------------------------------------
  // Users
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'get',
    path: '/api/v1/users/me',
    tags: ['Users'],
    summary: 'Get authenticated user profile',
    security: bearerSecurity,
    responses: { 200: okJson('User profile'), 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/users/me',
    tags: ['Users'],
    summary: 'Update authenticated user display name',
    security: bearerSecurity,
    request: { body: jsonBody(updateMeSchema) },
    responses: { 200: okJson('Updated user profile'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  // ---------------------------------------------------------------------------
  // Customer Profiles
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'post',
    path: '/api/v1/customer-profiles',
    tags: ['Customer Profiles'],
    summary: 'Create a customer profile',
    security: bearerSecurity,
    request: { body: jsonBody(createCustomerProfileSchema) },
    responses: { 201: okJson('Customer profile created'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/customer-profiles',
    tags: ['Customer Profiles'],
    summary: 'List owned customer profiles',
    security: bearerSecurity,
    responses: { 200: okJson('Customer profiles'), 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/customer-profiles/{profileId}',
    tags: ['Customer Profiles'],
    summary: 'Get a single owned customer profile',
    security: bearerSecurity,
    request: { params: uuidParam('profileId', 'Customer profile ID') },
    responses: { 200: okJson('Customer profile'), 401: stdErrors[401], 403: stdErrors[403], 404: stdErrors[404] },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/customer-profiles/{profileId}',
    tags: ['Customer Profiles'],
    summary: 'Update an owned customer profile',
    security: bearerSecurity,
    request: {
      params: uuidParam('profileId', 'Customer profile ID'),
      body: jsonBody(updateCustomerProfileSchema),
    },
    responses: { 200: okJson('Updated customer profile'), 400: stdErrors[400], 401: stdErrors[401], 404: stdErrors[404] },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/customer-profiles/{profileId}',
    tags: ['Customer Profiles'],
    summary: 'Soft-delete a customer profile',
    security: bearerSecurity,
    request: { params: uuidParam('profileId', 'Customer profile ID') },
    responses: { 200: okJson('Deleted customer profile'), 401: stdErrors[401], 404: stdErrors[404] },
  });

  // ---------------------------------------------------------------------------
  // Talent & Talent Managers
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'post',
    path: '/api/v1/talent/account',
    tags: ['Talent'],
    summary: 'Initialize talent account',
    security: bearerSecurity,
    request: { body: jsonBody(initTalentAccountSchema) },
    responses: { 201: okJson('Talent account created'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/talent/account',
    tags: ['Talent'],
    summary: 'Get own talent account',
    security: bearerSecurity,
    responses: { 200: okJson('Talent account'), 401: stdErrors[401], 404: stdErrors[404] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/talent/verifications',
    tags: ['Talent'],
    summary: 'Submit talent KYC verification request',
    security: bearerSecurity,
    request: { body: jsonBody(submitTalentVerificationSchema) },
    responses: { 201: okJson('Verification submitted'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/talent/profiles',
    tags: ['Talent'],
    summary: 'Create a talent profile',
    security: bearerSecurity,
    request: { body: jsonBody(createTalentProfileSchema) },
    responses: { 201: okJson('Talent profile created'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/talent/profiles',
    tags: ['Talent'],
    summary: 'List accessible talent profiles (owned or managed)',
    security: bearerSecurity,
    responses: { 200: okJson('Talent profiles'), 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/talent/profiles/{id}',
    tags: ['Talent'],
    summary: 'Update a talent profile',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Talent profile ID'),
      body: jsonBody(updateTalentProfileSchema),
    },
    responses: { 200: okJson('Updated talent profile'), 400: stdErrors[400], 401: stdErrors[401], 403: stdErrors[403], 404: stdErrors[404] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/talent/managers',
    tags: ['Talent Managers'],
    summary: 'Authorize a manager for the talent account with scoped permissions',
    security: bearerSecurity,
    request: { body: jsonBody(inviteManagerSchema) },
    responses: { 201: okJson('Manager authorized'), 400: stdErrors[400], 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/talent/managers',
    tags: ['Talent Managers'],
    summary: 'List authorized managers',
    security: bearerSecurity,
    responses: { 200: okJson('Talent managers'), 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/talent/managers/{managerId}',
    tags: ['Talent Managers'],
    summary: 'Revoke a manager assignment',
    security: bearerSecurity,
    request: { params: uuidParam('managerId', 'Talent manager assignment ID') },
    responses: { 200: okJson('Manager revoked'), 401: stdErrors[401], 404: stdErrors[404] },
  });

  // ---------------------------------------------------------------------------
  // Catalog & Discovery
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'get',
    path: '/api/v1/services',
    tags: ['Catalog & Discovery'],
    summary: 'List the 4 canonical platform services',
    responses: { 200: okJson('Canonical services list') },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/talent/profiles/{id}/offerings',
    tags: ['Catalog & Discovery'],
    summary: 'Create or update a service offering & pricing tiers on a talent profile',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Talent profile ID'),
      body: jsonBody(upsertOfferingSchema),
    },
    responses: { 201: okJson('Offering upserted'), 400: stdErrors[400], 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/talent/profiles/{id}/availability/rules',
    tags: ['Catalog & Discovery'],
    summary: 'Add recurring weekly availability rule',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Talent profile ID'),
      body: jsonBody(createAvailabilityRuleSchema),
    },
    responses: { 201: okJson('Availability rule created'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/talent/profiles/{id}/availability/blocks',
    tags: ['Catalog & Discovery'],
    summary: 'Add blackout availability block',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Talent profile ID'),
      body: jsonBody(createAvailabilityBlockSchema),
    },
    responses: { 201: okJson('Availability block created'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/discovery/talents',
    tags: ['Catalog & Discovery'],
    summary: 'Search verified, discoverable talent profiles',
    request: { query: discoveryQuerySchema },
    responses: { 200: okJson('Paginated verified talent profiles') },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/discovery/talents/{slug}',
    tags: ['Catalog & Discovery'],
    summary: 'Get public verified talent profile by slug',
    request: { params: z.object({ slug: z.string() }) },
    responses: { 200: okJson('Public talent profile'), 404: stdErrors[404] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/discovery/talents/{id}/availability',
    tags: ['Catalog & Discovery'],
    summary: 'Get public availability rules and blocks for a verified talent profile',
    request: { params: uuidParam('id', 'Talent profile ID') },
    responses: { 200: okJson('Availability windows'), 404: stdErrors[404] },
  });

  // ---------------------------------------------------------------------------
  // Quotes
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'post',
    path: '/api/v1/quotes',
    tags: ['Quotes'],
    summary: 'Create a quote request for quote-based services',
    security: bearerSecurity,
    request: { body: jsonBody(createQuoteRequestSchema) },
    responses: { 201: okJson('Quote created'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/quotes',
    tags: ['Quotes'],
    summary: 'List quotes scoped to authenticated user',
    security: bearerSecurity,
    responses: { 200: okJson('Quotes list'), 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/quotes/{id}',
    tags: ['Quotes'],
    summary: 'Get quote detail with revision history',
    security: bearerSecurity,
    request: { params: uuidParam('id', 'Quote ID') },
    responses: { 200: okJson('Quote detail'), 401: stdErrors[401], 403: stdErrors[403], 404: stdErrors[404] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/quotes/{id}/revisions',
    tags: ['Quotes'],
    summary: 'Propose a new quote revision (supersedes prior active revision)',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Quote ID'),
      body: jsonBody(createQuoteRevisionSchema),
    },
    responses: { 201: okJson('Quote revision created'), 400: stdErrors[400], 401: stdErrors[401], 422: { description: 'Immutable quote', content: { 'application/json': { schema: errorEnvelopeSchema } } } },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/quotes/{id}/accept',
    tags: ['Quotes'],
    summary: 'Accept current active quote revision',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Quote ID'),
      body: jsonBody(quoteActionSchema.unwrap(), false),
    },
    responses: { 200: okJson('Quote accepted'), 401: stdErrors[401], 403: stdErrors[403], 422: { description: 'Invalid state', content: { 'application/json': { schema: errorEnvelopeSchema } } } },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/quotes/{id}/decline',
    tags: ['Quotes'],
    summary: 'Decline quote request',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Quote ID'),
      body: jsonBody(quoteActionSchema.unwrap(), false),
    },
    responses: { 200: okJson('Quote declined'), 401: stdErrors[401], 403: stdErrors[403] },
  });

  // ---------------------------------------------------------------------------
  // Bookings & State Transitions + Disputes & Reviews
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings',
    tags: ['Bookings'],
    summary: 'Create booking in pending_payment and initialize payment order',
    security: bearerSecurity,
    request: { body: jsonBody(createBookingSchema) },
    responses: { 201: okJson('Booking created with paymentOrder'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/bookings',
    tags: ['Bookings'],
    summary: 'List bookings scoped to customer or talent',
    security: bearerSecurity,
    responses: { 200: okJson('Bookings list'), 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/bookings/{id}',
    tags: ['Bookings'],
    summary: 'Get booking detail (runs lazy 24h expiry check if applicable)',
    security: bearerSecurity,
    request: { params: uuidParam('id', 'Booking ID') },
    responses: { 200: okJson('Booking detail'), 401: stdErrors[401], 403: stdErrors[403], 404: stdErrors[404] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{id}/accept',
    tags: ['Bookings'],
    summary: 'Talent accepts a paid booking before 24h deadline',
    security: bearerSecurity,
    request: { params: uuidParam('id', 'Booking ID') },
    responses: { 200: okJson('Booking accepted'), 401: stdErrors[401], 403: stdErrors[403], 422: { description: 'Expired or invalid transition', content: { 'application/json': { schema: errorEnvelopeSchema } } } },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{id}/reject',
    tags: ['Bookings'],
    summary: 'Talent rejects a paid booking (triggers refund)',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Booking ID'),
      body: jsonBody(bookingReasonSchema.unwrap(), false),
    },
    responses: { 200: okJson('Booking rejected and refunded'), 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{id}/cancel',
    tags: ['Bookings'],
    summary: 'Customer or talent cancels booking per policy',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Booking ID'),
      body: jsonBody(bookingReasonSchema.unwrap(), false),
    },
    responses: { 200: okJson('Booking cancelled'), 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{id}/deliver',
    tags: ['Bookings'],
    summary: 'Talent submits deliverable (optionally linked to clean mediaAssetId)',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Booking ID'),
      body: jsonBody(deliverBookingSchema),
    },
    responses: { 200: okJson('Deliverable recorded; booking moved to delivered'), 400: stdErrors[400], 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{id}/inspect/approve',
    tags: ['Bookings'],
    summary: 'Customer approves inspection and completes booking',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Booking ID'),
      body: jsonBody(inspectDecisionSchema.unwrap(), false),
    },
    responses: { 200: okJson('Inspection approved and payout eligibility evaluated'), 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{id}/inspect/reject',
    tags: ['Bookings'],
    summary: 'Customer requests deliverable revision during inspection',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Booking ID'),
      body: jsonBody(inspectDecisionSchema.unwrap(), false),
    },
    responses: { 200: okJson('Revision requested'), 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/bookings/{id}/event-details',
    tags: ['Bookings'],
    summary: 'Update live event details (blocked after acceptance; requires change order)',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Booking ID'),
      body: jsonBody(updateEventDetailsSchema),
    },
    responses: { 200: okJson('Event details updated'), 401: stdErrors[401], 422: { description: 'Scope locked after acceptance', content: { 'application/json': { schema: errorEnvelopeSchema } } } },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{id}/change-orders',
    tags: ['Bookings'],
    summary: 'Propose formal written change order on accepted booking',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Booking ID'),
      body: jsonBody(createChangeOrderSchema),
    },
    responses: { 201: okJson('Change order proposed'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{id}/change-orders/{changeOrderId}/respond',
    tags: ['Bookings'],
    summary: 'Approve or reject a pending change order',
    security: bearerSecurity,
    request: {
      params: z.object({
        id: z.string().uuid(),
        changeOrderId: z.string().uuid(),
      }),
      body: jsonBody(respondChangeOrderSchema),
    },
    responses: { 200: okJson('Change order response recorded'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{id}/disputes',
    tags: ['Disputes & Reviews'],
    summary: 'Open a dispute on a booking (automatically freezes payout eligibility)',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Booking ID'),
      body: jsonBody(openDisputeSchema),
    },
    responses: { 201: okJson('Dispute opened'), 400: stdErrors[400], 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{id}/reviews',
    tags: ['Disputes & Reviews'],
    summary: 'Submit customer review after booking is completed (1 per booking)',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Booking ID'),
      body: jsonBody(createReviewSchema),
    },
    responses: { 201: okJson('Review submitted'), 400: stdErrors[400], 401: stdErrors[401], 409: { description: 'Duplicate review', content: { 'application/json': { schema: errorEnvelopeSchema } } } },
  });

  // ---------------------------------------------------------------------------
  // Media
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'post',
    path: '/api/v1/media/upload-init',
    tags: ['Media'],
    summary: 'Initialize media upload metadata and receive upload target',
    security: bearerSecurity,
    request: { body: jsonBody(uploadInitSchema) },
    responses: { 201: okJson('Media upload initialized'), 400: stdErrors[400], 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'put',
    path: '/api/v1/media/{id}/upload',
    tags: ['Media'],
    summary: 'Upload raw media bytes to local dev storage',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Media asset ID'),
      body: {
        required: true,
        content: {
          'application/octet-stream': { schema: z.string().openapi({ format: 'binary' }) },
        },
      },
    },
    responses: { 200: okJson('Bytes uploaded'), 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/media/{id}/complete',
    tags: ['Media'],
    summary: 'Complete upload and trigger malware scan',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Media asset ID'),
      body: jsonBody(uploadCompleteSchema.unwrap(), false),
    },
    responses: { 200: okJson('Upload completed and scanned'), 401: stdErrors[401], 404: stdErrors[404] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/media/{id}/download',
    tags: ['Media'],
    summary: 'Authorize access, verify clean scan status, and return download URL',
    security: bearerSecurity,
    request: { params: uuidParam('id', 'Media asset ID') },
    responses: { 200: okJson('Signed/local download URL'), 401: stdErrors[401], 403: stdErrors[403], 404: stdErrors[404] },
  });

  // ---------------------------------------------------------------------------
  // Payments & Webhooks & Talent Bank Accounts & Notifications
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'post',
    path: '/api/v1/talent/payout-bank-accounts',
    tags: ['Payout Bank Accounts'],
    summary: 'Add tokenized payout bank account (talent owner only)',
    security: bearerSecurity,
    request: { body: jsonBody(createBankAccountSchema) },
    responses: { 201: okJson('Bank account registered'), 400: stdErrors[400], 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/talent/payout-bank-accounts',
    tags: ['Payout Bank Accounts'],
    summary: 'List talent payout bank accounts (talent owner only)',
    security: bearerSecurity,
    responses: { 200: okJson('Payout bank accounts'), 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/talent/payout-bank-accounts/{id}/primary',
    tags: ['Payout Bank Accounts'],
    summary: 'Set primary payout bank account (talent owner only)',
    security: bearerSecurity,
    request: { params: uuidParam('id', 'Bank account ID') },
    responses: { 200: okJson('Primary bank account updated'), 401: stdErrors[401], 403: stdErrors[403], 404: stdErrors[404] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/payments/initiate',
    tags: ['Payments & Webhooks'],
    summary: 'Idempotently initiate a payment order for a pending_payment booking',
    security: bearerSecurity,
    request: {
      headers: z.object({ 'Idempotency-Key': z.string() }),
      body: jsonBody(initiatePaymentSchema),
    },
    responses: { 200: okJson('Existing payment order'), 201: okJson('New payment order'), 400: stdErrors[400], 401: stdErrors[401], 409: { description: 'Idempotency conflict', content: { 'application/json': { schema: errorEnvelopeSchema } } } },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/notifications',
    tags: ['Notifications'],
    summary: 'List authenticated user notifications',
    security: bearerSecurity,
    request: { query: listNotificationsQuerySchema },
    responses: { 200: okJson('Paginated notifications'), 401: stdErrors[401] },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/notifications/{id}/read',
    tags: ['Notifications'],
    summary: 'Mark notification as read',
    security: bearerSecurity,
    request: { params: uuidParam('id', 'Notification ID') },
    responses: { 200: okJson('Notification marked read'), 401: stdErrors[401], 403: stdErrors[403], 404: stdErrors[404] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/webhooks/payments/{provider}',
    tags: ['Payments & Webhooks'],
    summary: 'Receive raw-body HMAC-verified payment provider webhook events',
    request: {
      params: z.object({ provider: z.enum(['mock', 'razorpay']) }),
      headers: z.object({
        'X-Razorpay-Signature': z.string().openapi({ description: 'HMAC-SHA256 hex digest of raw body' }),
      }),
      body: jsonBody(z.record(z.unknown())),
    },
    responses: {
      200: { description: 'Event processed or duplicate ignored' },
      401: { description: 'Invalid signature (empty response body)' },
    },
  });

  // ---------------------------------------------------------------------------
  // Admin
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/audit-logs',
    tags: ['Admin'],
    summary: 'List immutable audit logs (requires audit:read)',
    security: bearerSecurity,
    request: { query: paginationQuerySchema },
    responses: { 200: okJson('Audit logs'), 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/accounts',
    tags: ['Admin'],
    summary: 'List user accounts (requires admin:read)',
    security: bearerSecurity,
    request: { query: paginationQuerySchema },
    responses: { 200: okJson('User accounts'), 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/ledger',
    tags: ['Admin'],
    summary: 'Inspect balanced ledger journal entries for a booking (requires ledger:read)',
    security: bearerSecurity,
    request: { query: ledgerQuerySchema },
    responses: { 200: okJson('Booking ledger entries and debit/credit totals'), 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/verifications',
    tags: ['Admin'],
    summary: 'List talent verification queue (requires talent:verify)',
    security: bearerSecurity,
    request: { query: verificationsQuerySchema },
    responses: { 200: okJson('Talent verification queue'), 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/admin/verifications/{id}/decision',
    tags: ['Admin'],
    summary: 'Approve or reject a talent verification record (requires talent:verify)',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Talent verification ID'),
      body: jsonBody(verificationDecisionSchema),
    },
    responses: { 200: okJson('Verification decision recorded'), 400: stdErrors[400], 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/admin/disputes/{id}/resolve',
    tags: ['Admin'],
    summary: 'Resolve a booking dispute (requires dispute:resolve)',
    security: bearerSecurity,
    request: {
      params: uuidParam('id', 'Dispute ID'),
      body: jsonBody(resolveDisputeSchema),
    },
    responses: { 200: okJson('Dispute resolved'), 400: stdErrors[400], 401: stdErrors[401], 403: stdErrors[403] },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/admin/config/{key}',
    tags: ['Admin'],
    summary: 'Update system configuration key with attribution (requires config:write)',
    security: bearerSecurity,
    request: {
      params: z.object({ key: z.string() }),
      body: jsonBody(updateConfigSchema),
    },
    responses: { 200: okJson('Configuration updated and logged'), 400: stdErrors[400], 401: stdErrors[401], 403: stdErrors[403], 404: stdErrors[404] },
  });

  const generator = new OpenApiGeneratorV31(registry.definitions);
  cachedSpec = generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'CelebrityForMe Backend API',
      version: '1.0.0',
      description:
        'Modular monolith REST API for CelebrityForMe connecting customers with verified talent across Personal Video Shoutouts, Social Media Promotions, Brand Endorsements, and Live Appearances & Events.',
    },
    servers: [{ url: '/', description: 'Current API host' }],
  });

  return cachedSpec;
}
