import { describe, expect, it } from 'vitest';
import { makeDb } from './harness';

describe('harness', () => {
  it('loads every SQL file and creates a profile per user', async () => {
    const t = await makeDb();
    const ana = await t.createUser('Ana');
    const rows = await ana.q<{ display_name: string }>('select display_name from profiles');
    expect(rows).toEqual([{ display_name: 'Ana' }]);
  });
});
