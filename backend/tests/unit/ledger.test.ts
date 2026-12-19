import type { PoolClient } from 'pg';
import { describe, expect, it } from 'vitest';
import { postJournalEntries } from '../../src/modules/ledger/ledger.service.js';
import { InternalError, ValidationError } from '../../src/shared/errors/index.js';

const dummyClient = {} as PoolClient;

describe('LedgerService invariants', () => {
  it('rejects journal postings with fewer than 2 lines', async () => {
    await expect(
      postJournalEntries(dummyClient, {
        entries: [
          {
            accountCode: 'customer_clearing',
            entryType: 'single',
            debitMinor: 1000,
            creditMinor: 0,
            description: 'Invalid single line',
          },
        ],
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('rejects imbalanced debit vs credit journal entries', async () => {
    await expect(
      postJournalEntries(dummyClient, {
        entries: [
          {
            accountCode: 'customer_clearing',
            entryType: 'debit',
            debitMinor: 1000,
            creditMinor: 0,
            description: 'Debit',
          },
          {
            accountCode: 'talent_payable',
            entryType: 'credit',
            debitMinor: 0,
            creditMinor: 900,
            description: 'Short credit',
          },
        ],
      }),
    ).rejects.toThrow(InternalError);
  });

  it('rejects a line with both debitMinor > 0 and creditMinor > 0', async () => {
    await expect(
      postJournalEntries(dummyClient, {
        entries: [
          {
            accountCode: 'customer_clearing',
            entryType: 'bad',
            debitMinor: 1000,
            creditMinor: 1000,
            description: 'Both sides',
          },
          {
            accountCode: 'talent_payable',
            entryType: 'credit',
            debitMinor: 0,
            creditMinor: 1000,
            description: 'Credit',
          },
        ],
      }),
    ).rejects.toThrow(ValidationError);
  });
});
