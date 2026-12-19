import { z } from 'zod';
import { pool, type QueryRunner } from '../../config/database.js';
import { ConfigValidationError } from '../../shared/errors/index.js';

const CACHE_TTL_MS = 60_000;

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

const configCache = new Map<string, CacheEntry>();

export function clearConfigCache(): void {
  configCache.clear();
}

async function fetchRawConfigValue(
  key: string,
  runner: QueryRunner,
): Promise<unknown> {
  const now = Date.now();
  const cached = configCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const result = await runner.query<{ value_json: unknown }>(
    'SELECT value_json FROM system_configurations WHERE key = $1',
    [key],
  );

  const row = result.rows[0];
  if (!row) {
    throw new ConfigValidationError(`Configuration key "${key}" was not found`);
  }

  configCache.set(key, {
    value: row.value_json,
    expiresAt: now + CACHE_TTL_MS,
  });

  return row.value_json;
}

export async function getConfigInt(
  key: string,
  runner: QueryRunner = pool,
): Promise<number> {
  const raw = await fetchRawConfigValue(key, runner);
  const parsed = z.number().int().safeParse(raw);
  if (!parsed.success) {
    throw new ConfigValidationError(
      `Configuration "${key}" expected an integer, received ${typeof raw}`,
    );
  }
  return parsed.data;
}

export async function getConfigString(
  key: string,
  runner: QueryRunner = pool,
): Promise<string> {
  const raw = await fetchRawConfigValue(key, runner);
  const parsed = z.string().safeParse(raw);
  if (!parsed.success) {
    throw new ConfigValidationError(
      `Configuration "${key}" expected a string, received ${typeof raw}`,
    );
  }
  return parsed.data;
}

export async function getConfigBoolean(
  key: string,
  runner: QueryRunner = pool,
): Promise<boolean> {
  const raw = await fetchRawConfigValue(key, runner);
  const parsed = z.boolean().safeParse(raw);
  if (!parsed.success) {
    throw new ConfigValidationError(
      `Configuration "${key}" expected a boolean, received ${typeof raw}`,
    );
  }
  return parsed.data;
}

export async function getConfigJson<T>(
  key: string,
  zodSchema: z.ZodType<T>,
  runner: QueryRunner = pool,
): Promise<T> {
  const raw = await fetchRawConfigValue(key, runner);
  const parsed = zodSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConfigValidationError(
      `Configuration "${key}" failed JSON schema validation: ${parsed.error.message}`,
    );
  }
  return parsed.data;
}

export async function getOptionalConfigJson<T>(
  key: string,
  zodSchema: z.ZodType<T>,
  fallback: T,
  runner: QueryRunner = pool,
): Promise<T> {
  const now = Date.now();
  const cached = configCache.get(key);
  if (cached && cached.expiresAt > now) {
    const parsedCached = zodSchema.safeParse(cached.value);
    if (!parsedCached.success) {
      throw new ConfigValidationError(
        `Configuration "${key}" failed JSON schema validation: ${parsedCached.error.message}`,
      );
    }
    return parsedCached.data;
  }

  const result = await runner.query<{ value_json: unknown }>(
    'SELECT value_json FROM system_configurations WHERE key = $1',
    [key],
  );
  const row = result.rows[0];
  if (!row) {
    return fallback;
  }

  const parsed = zodSchema.safeParse(row.value_json);
  if (!parsed.success) {
    throw new ConfigValidationError(
      `Configuration "${key}" failed JSON schema validation: ${parsed.error.message}`,
    );
  }

  configCache.set(key, {
    value: row.value_json,
    expiresAt: now + CACHE_TTL_MS,
  });

  return parsed.data;
}
