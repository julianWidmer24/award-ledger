// Loads the real Supabase SQL into an in-memory PGlite database and lets a test act as a
// given user, the way PostgREST does for a request: `set role authenticated` plus JWT claims.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const ROOT = join(import.meta.dirname, '..', '..', 'supabase');

/** The order the files must run in on a new database (README, "Setup"). */
const LEGACY = [
  'schema.sql',
  'migrations/2026-09-16-photos-and-resources.sql',
  'migrations/2026-09-16-friend-profiles-and-shared-expeditions.sql',
  'migrations/2026-09-16-social-feed.sql',
];

/** Every file in run order: the legacy files, then newer migrations by file name. */
export function sqlFiles(): string[] {
  const newer = readdirSync(join(ROOT, 'migrations'))
    .filter(f => f.endsWith('.sql'))
    .map(f => 'migrations/' + f)
    .filter(f => !LEGACY.includes(f))
    .sort();
  return [...LEGACY, ...newer];
}

export const readSql = (file: string) => readFileSync(join(ROOT, file), 'utf8');

export interface TestDb {
  db: PGlite;
  /** Run SQL files (relative to supabase/) as the database owner, like the SQL editor does. */
  runFiles(files: string[]): Promise<void>;
  /** Create an auth user; the schema's trigger creates their profile. */
  createUser(name: string, email?: string): Promise<User>;
  /** Run a query as the database owner. */
  admin<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Run a query the way an Edge Function does with the service-role / secret key. */
  service<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Run a query as a visitor with no account (the public approval page). */
  anon<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface User {
  id: string;
  email: string;
  /** Run a query as this user through the `authenticated` role, the way the app's API calls do. */
  q<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}

export async function makeDb(opts: { files?: string[] } = {}): Promise<TestDb> {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(readFileSync(join(import.meta.dirname, 'supabase-stubs.sql'), 'utf8'));

  const runFiles = async (files: string[]) => {
    for (const f of files) {
      try {
        // Each file runs as one transaction, matching a paste into the SQL editor.
        await db.exec('begin;\n' + readSql(f) + '\ncommit;');
      } catch (e) {
        await db.exec('rollback;').catch(() => {});
        throw new Error(`${f}: ${(e as Error).message}`);
      }
    }
  };
  await runFiles(opts.files ?? sqlFiles());

  const admin = async <T,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

  const asRole = async <T,>(role: string, claims: object, sql: string, params: unknown[] = []) =>
    db.transaction(async tx => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
      await tx.exec(`set local role ${role}`);
      return (await tx.query<T>(sql, params)).rows;
    });

  const createUser = async (name: string, email = `${name.toLowerCase()}@example.test`): Promise<User> => {
    const id = randomUUID();
    await admin(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [id, email, { display_name: name }]);
    return { id, email, q: (sql, params) => asRole('authenticated', { sub: id, role: 'authenticated', email }, sql, params) };
  };

  const service = <T,>(sql: string, params?: unknown[]) => asRole<T>('service_role', { role: 'service_role' }, sql, params);
  const anon = <T,>(sql: string, params?: unknown[]) => asRole<T>('anon', { role: 'anon' }, sql, params);

  return { db, runFiles, createUser, admin, service, anon };
}

/** Expect a promise to reject with a message matching `re`. */
export async function rejects(p: Promise<unknown>, re: RegExp) {
  try { await p; } catch (e) {
    const msg = (e as Error).message;
    if (!re.test(msg)) throw new Error(`Rejected with "${msg}", expected ${re}`);
    return;
  }
  throw new Error(`Expected rejection matching ${re}, but it succeeded`);
}
