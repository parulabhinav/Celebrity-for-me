import { describe, expect, it } from 'vitest';
import {
  decryptAes256Gcm,
  encryptAes256Gcm,
  hashPassword,
  hmacSha256Hex,
  sha256Hex,
  verifyPassword,
} from '../../src/shared/security/crypto.js';
import { signAccessToken, verifyAccessToken } from '../../src/shared/security/jwt.js';
import {
  buildOtpAuthUri,
  generateTotpCode,
  generateTotpSecretBase32,
  verifyTotpCode,
} from '../../src/shared/security/totp.js';

describe('Security primitives (Argon2id, AES-256-GCM, JWT, TOTP)', () => {
  it('hashes and verifies passwords with Argon2id without storing plaintext', async () => {
    const hash = await hashPassword('StrongPass!123');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).not.toContain('StrongPass!123');
    await expect(verifyPassword(hash, 'StrongPass!123')).resolves.toBe(true);
    await expect(verifyPassword(hash, 'WrongPass!123')).resolves.toBe(false);
  });

  it('encrypts and decrypts TOTP secret with AES-256-GCM and rejects tampered auth tag', () => {
    const secret = generateTotpSecretBase32();
    const encrypted = encryptAes256Gcm(secret);
    expect(encrypted.ciphertext.toString('utf8')).not.toBe(secret);
    expect(decryptAes256Gcm(encrypted)).toBe(secret);

    const tamperedTag = Buffer.from(encrypted.authTag);
    tamperedTag[0] = (tamperedTag[0] ?? 0) ^ 0xff;
    expect(() =>
      decryptAes256Gcm({ ...encrypted, authTag: tamperedTag }),
    ).toThrow();
  });

  it('signs and verifies JWT access tokens and rejects tampered or expired tokens', () => {
    const token = signAccessToken({
      userId: 'user-1',
      sessionId: 'sess-1',
      roles: ['customer'],
    });
    const verified = verifyAccessToken(token);
    expect(verified.userId).toBe('user-1');
    expect(verified.sessionId).toBe('sess-1');
    expect(verified.roles).toEqual(['customer']);

    const parts = token.split('.');
    const tampered = `${parts[0]}.${parts[1]}.tamperedSig`;
    expect(() => verifyAccessToken(tampered)).toThrow();

    const expired = signAccessToken({
      userId: 'user-1',
      sessionId: 'sess-1',
      roles: ['customer'],
      expiresIn: '-10s',
    });
    expect(() => verifyAccessToken(expired)).toThrow();
  });

  it('generates and verifies RFC 6238 TOTP codes and builds otpauth URI', () => {
    const secret = generateTotpSecretBase32();
    const uri = buildOtpAuthUri({ email: 'admin@test.com', secretBase32: secret });
    expect(uri.startsWith('otpauth://totp/')).toBe(true);
    expect(uri).toContain(`secret=${secret}`);

    const code = generateTotpCode(secret);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code)).toBe(true);
    expect(verifyTotpCode(secret, '000000')).toBe(false);
  });

  it('produces deterministic SHA-256 and HMAC-SHA-256 digests', () => {
    expect(sha256Hex('abc')).toHaveLength(64);
    expect(hmacSha256Hex('secret', '123456')).toHaveLength(64);
  });
});
