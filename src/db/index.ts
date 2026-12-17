import fs from 'node:fs';
import path from 'node:path';
import { Pool, type PoolConfig } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import { sql } from 'drizzle-orm';
import * as schema from './schema';
import { SCHEMA_DDL, loadRlsSql } from './ddl';

export type DbSchema = typeof schema;
export type AppDb = NodePgDatabase<DbSchema> | PgliteDatabase<DbSchema>;
export type DbTx = Parameters<Parameters<AppDb['transaction']>[0]>[0];

class AsyncMutex {
  private chain: Promise<void> = Promise.resolve();

  async run<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prev = this.chain;
    this.chain = this.chain.then(() => gate);
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }
}

export interface DbClientHandle {
  kind: 'pg' | 'pglite';
  db: AppDb;
  pglite?: PGlite;
  pool?: Pool;
  mutex: AsyncMutex;
  execRaw(sqlText: string): Promise<void>;
  close(): Promise<void>;
}

const g = globalThis as unknown as {
  __clubproHandle?: DbClientHandle;
  __clubproReadyPromise?: Promise<void>;
};

function getDataDir(): string {
  return process.env.CLUBPRO_PGLITE_DIR || path.resolve(process.cwd(), '.data', 'pglite');
}

function resolveDatabaseUrl(opts?: { memory?: boolean; databaseUrl?: string }): string | undefined {
  if (opts?.memory) {
    return undefined;
  }
  return (
    opts?.databaseUrl ??
    process.env.DATABASE_URL ??
    process.env.POSTGRES_URL ??
    process.env.SUPABASE_DB_URL
  );
}

function buildPgPoolConfig(rawUrl: string): PoolConfig {
  const base: PoolConfig = {
    max: Math.max(1, Number(process.env.PG_POOL_MAX || 5)),
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  };

  try {
    const url = new URL(rawUrl);
    const localHosts = new Set(['localhost', '127.0.0.1', '::1', 'postgres', 'db']);
    const isLocal = localHosts.has(url.hostname.toLowerCase());
    const sslmode = (url.searchParams.get('sslmode') || '').toLowerCase();

    if (sslmode === 'disable') {
      return { ...base, connectionString: rawUrl };
    }
    if (sslmode === 'verify-full' || sslmode === 'verify-ca') {
      return { ...base, connectionString: rawUrl };
    }
    if (!isLocal || sslmode === 'require' || sslmode === 'prefer') {
      url.searchParams.delete('sslmode');
      return {
        ...base,
        connectionString: url.toString(),
        ssl: { rejectUnauthorized: false },
      };
    }
    return { ...base, connectionString: rawUrl };
  } catch {
    return { ...base, connectionString: rawUrl };
  }
}

export function createDbHandle(opts?: { memory?: boolean; databaseUrl?: string }): DbClientHandle {
  const databaseUrl = resolveDatabaseUrl(opts);

  if (databaseUrl && databaseUrl.trim().length > 0) {
    const pool = new Pool(buildPgPoolConfig(databaseUrl));
    const db = drizzlePg(pool, { schema });
    return {
      kind: 'pg',
      db,
      pool,
      mutex: new AsyncMutex(),
      async execRaw(sqlText: string) {
        await pool.query(sqlText);
      },
      async close() {
        await pool.end();
      },
    };
  }

  let pglite: PGlite;
  if (opts?.memory) {
    pglite = new PGlite('memory://');
  } else {
    const dir = getDataDir();
    fs.mkdirSync(dir, { recursive: true });
    pglite = new PGlite(dir);
  }
  const db = drizzlePglite(pglite, { schema });
  return {
    kind: 'pglite',
    db,
    pglite,
    mutex: new AsyncMutex(),
    async execRaw(sqlText: string) {
      await pglite.exec(sqlText);
    },
    async close() {
      await pglite.close();
    },
  };
}

export function getDbHandle(): DbClientHandle {
  if (!g.__clubproHandle) {
    g.__clubproHandle = createDbHandle();
  }
  return g.__clubproHandle;
}

export async function applyMigrationsOnHandle(handle: DbClientHandle): Promise<void> {
  if (handle.kind === 'pglite' && handle.pglite) {
    await handle.pglite.waitReady;
  }
  await handle.execRaw(SCHEMA_DDL);
  await handle.execRaw(loadRlsSql());
}

export async function ensureDbReady(): Promise<DbClientHandle> {
  const handle = getDbHandle();
  if (!g.__clubproReadyPromise) {
    g.__clubproReadyPromise = (async () => {
      if (handle.kind === 'pg' && handle.pool) {
        const checkSql = `
          SELECT
            to_regclass('public.audit_logs') IS NOT NULL AS has_schema,
            EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'clubpro_app') AS has_role
        `;
        const quickCheck = await handle.pool.query<{ has_schema: boolean; has_role: boolean }>(
          checkSql
        );
        const ready = quickCheck.rows[0]?.has_schema && quickCheck.rows[0]?.has_role;
        if (ready) {
          return;
        }

        const client = await handle.pool.connect();
        try {
          await client.query(`SELECT pg_advisory_lock(hashtext('clubpro_schema_init'))`);
          const recheck = await client.query<{ has_schema: boolean; has_role: boolean }>(checkSql);
          if (!(recheck.rows[0]?.has_schema && recheck.rows[0]?.has_role)) {
            await client.query(SCHEMA_DDL);
            await client.query(loadRlsSql());
          }
        } finally {
          await client
            .query(`SELECT pg_advisory_unlock(hashtext('clubpro_schema_init'))`)
            .catch(() => undefined);
          client.release();
        }
      } else {
        await applyMigrationsOnHandle(handle);
      }
    })().catch((err) => {
      g.__clubproReadyPromise = undefined;
      throw err;
    });
  }
  await g.__clubproReadyPromise;
  return handle;
}

export async function closeDefaultDb(): Promise<void> {
  if (g.__clubproHandle) {
    await g.__clubproHandle.close();
    g.__clubproHandle = undefined;
    g.__clubproReadyPromise = undefined;
  }
}

async function runInSerializedTx<T>(
  handle: DbClientHandle,
  fn: (tx: DbTx) => Promise<T>
): Promise<T> {
  if (handle.kind === 'pglite') {
    return handle.mutex.run(async () => {
      return (handle.db as PgliteDatabase<DbSchema>).transaction(async (tx) => fn(tx as DbTx));
    });
  }
  return (handle.db as NodePgDatabase<DbSchema>).transaction(async (tx) => fn(tx as DbTx));
}

export async function withTenantContext<T>(
  tenantId: string,
  fn: (tx: DbTx) => Promise<T>,
  handleOverride?: DbClientHandle
): Promise<T> {
  if (!tenantId) {
    throw new Error('withTenantContext requires a valid tenantId');
  }
  const handle = handleOverride ?? (await ensureDbReady());
  return runInSerializedTx(handle, async (tx) => {
    await (tx as PgliteDatabase<DbSchema>).execute(sql`SET LOCAL ROLE clubpro_app`);
    await (tx as PgliteDatabase<DbSchema>).execute(
      sql`SELECT set_config('app.scope', 'tenant', true)`
    );
    await (tx as PgliteDatabase<DbSchema>).execute(
      sql`SELECT set_config('app.tenant_id', ${tenantId}, true)`
    );
    return fn(tx);
  });
}

export async function withPlatformContext<T>(
  fn: (tx: DbTx) => Promise<T>,
  handleOverride?: DbClientHandle
): Promise<T> {
  const handle = handleOverride ?? (await ensureDbReady());
  return runInSerializedTx(handle, async (tx) => {
    await (tx as PgliteDatabase<DbSchema>).execute(sql`SET LOCAL ROLE clubpro_app`);
    await (tx as PgliteDatabase<DbSchema>).execute(
      sql`SELECT set_config('app.scope', 'platform_admin', true)`
    );
    await (tx as PgliteDatabase<DbSchema>).execute(
      sql`SELECT set_config('app.tenant_id', '', true)`
    );
    return fn(tx);
  });
}

export async function withUnscopedRoleContext<T>(
  fn: (tx: DbTx) => Promise<T>,
  handleOverride?: DbClientHandle
): Promise<T> {
  const handle = handleOverride ?? (await ensureDbReady());
  return runInSerializedTx(handle, async (tx) => {
    await (tx as PgliteDatabase<DbSchema>).execute(sql`SET LOCAL ROLE clubpro_app`);
    await (tx as PgliteDatabase<DbSchema>).execute(sql`SELECT set_config('app.scope', '', true)`);
    await (tx as PgliteDatabase<DbSchema>).execute(
      sql`SELECT set_config('app.tenant_id', '', true)`
    );
    return fn(tx);
  });
}

export async function withSystemContext<T>(
  fn: (tx: DbTx) => Promise<T>,
  handleOverride?: DbClientHandle
): Promise<T> {
  const handle = handleOverride ?? (await ensureDbReady());
  return runInSerializedTx(handle, fn);
}

export async function createTestDb(): Promise<DbClientHandle> {
  const handle = createDbHandle({ memory: true });
  await applyMigrationsOnHandle(handle);
  return handle;
}
