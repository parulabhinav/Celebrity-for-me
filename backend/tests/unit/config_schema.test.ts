import type { QueryResult, QueryResultRow } from 'pg';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { QueryRunner } from '../../src/config/database.js';
import {
  clearConfigCache,
  getConfigBoolean,
  getConfigInt,
  getConfigJson,
  getConfigString,
} from '../../src/modules/platform-config/config_schema.js';
import { ConfigValidationError } from '../../src/shared/errors/index.js';

function makeMockRunner(values: Record<string, unknown>): {
  runner: QueryRunner;
  querySpy: ReturnType<typeof vi.fn>;
} {
  const querySpy = vi.fn(
    async <T extends QueryResultRow = QueryResultRow>(
      _sql: string,
      params?: readonly unknown[],
    ): Promise<QueryResult<T>> => {
      const key = String(params?.[0] ?? '');
      if (!(key in values)) {
        return { rows: [] } as unknown as QueryResult<T>;
      }
      return {
        rows: [{ value_json: values[key] }] as unknown as T[],
      } as QueryResult<T>;
    },
  );

  return {
    runner: { query: querySpy as QueryRunner['query'] },
    querySpy,
  };
}

describe('config_schema typed getters', () => {
  beforeEach(() => {
    clearConfigCache();
  });

  it('getConfigInt returns integer value and caches for 60s', async () => {
    const { runner, querySpy } = makeMockRunner({ talent_response_ttl_hours: 24 });

    const first = await getConfigInt('talent_response_ttl_hours', runner);
    const second = await getConfigInt('talent_response_ttl_hours', runner);

    expect(first).toBe(24);
    expect(second).toBe(24);
    expect(querySpy).toHaveBeenCalledTimes(1);
  });

  it('getConfigInt throws ConfigValidationError when stored value is not an integer', async () => {
    const { runner } = makeMockRunner({ talent_response_ttl_hours: '24' });

    await expect(getConfigInt('talent_response_ttl_hours', runner)).rejects.toThrow(
      ConfigValidationError,
    );
  });

  it('getConfigInt throws ConfigValidationError for floating-point numbers', async () => {
    const { runner } = makeMockRunner({ talent_response_ttl_hours: 24.5 });

    await expect(getConfigInt('talent_response_ttl_hours', runner)).rejects.toThrow(
      ConfigValidationError,
    );
  });

  it('throws ConfigValidationError when key is missing', async () => {
    const { runner } = makeMockRunner({});

    await expect(getConfigInt('missing_key', runner)).rejects.toThrow(ConfigValidationError);
  });

  it('getConfigString, getConfigBoolean, and getConfigJson validate shapes', async () => {
    const { runner } = makeMockRunner({
      default_currency: 'INR',
      feature_flag: true,
      inspection_window_hours: { personal_video_shoutout: 72, live_appearance_event: 0 },
    });

    await expect(getConfigString('default_currency', runner)).resolves.toBe('INR');
    await expect(getConfigBoolean('feature_flag', runner)).resolves.toBe(true);

    const schema = z.object({
      personal_video_shoutout: z.number().int().nonnegative(),
      live_appearance_event: z.number().int().nonnegative(),
    });
    await expect(getConfigJson('inspection_window_hours', schema, runner)).resolves.toEqual({
      personal_video_shoutout: 72,
      live_appearance_event: 0,
    });
  });
});
