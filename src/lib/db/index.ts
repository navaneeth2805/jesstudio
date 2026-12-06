import fs from 'fs';
import path from 'path';
import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { PGlite } from '@electric-sql/pglite';

export type DbBackendMode = 'postgres' | 'pglite';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<QueryResult<T>>;
}

declare global {
  // eslint-disable-next-line no-var
  var __wf13PgPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __wf13Pglite: PGlite | undefined;
  // eslint-disable-next-line no-var
  var __wf13DbInitPromise: Promise<void> | undefined;
}

export function getDbBackendMode(): DbBackendMode {
  return process.env.DATABASE_URL ? 'postgres' : 'pglite';
}

function getPool(): Pool {
  if (!globalThis.__wf13PgPool) {
    globalThis.__wf13PgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30000,
    });
  }
  return globalThis.__wf13PgPool;
}

function getPglite(): PGlite {
  if (!globalThis.__wf13Pglite) {
    const dataDir =
      process.env.PGLITE_DATA_DIR ||
      path.join(process.cwd(), '.pglite-data');
    if (dataDir !== 'memory://' && !fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    globalThis.__wf13Pglite = new PGlite(dataDir);
  }
  return globalThis.__wf13Pglite;
}

async function runMigrations(): Promise<void> {
  const migrationPath = path.join(
    process.cwd(),
    'database',
    'migrations',
    '001_init_wf13_schema.sql'
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');

  if (getDbBackendMode() === 'postgres') {
    const client = await getPool().connect();
    try {
      await client.query(sql);
    } finally {
      client.release();
    }
  } else {
    const pglite = getPglite();
    await pglite.waitReady;
    await pglite.exec(sql);
  }
}

export async function ensureDbReady(): Promise<void> {
  if (!globalThis.__wf13DbInitPromise) {
    globalThis.__wf13DbInitPromise = runMigrations().catch((err) => {
      globalThis.__wf13DbInitPromise = undefined;
      throw err;
    });
  }
  return globalThis.__wf13DbInitPromise;
}

export async function query<T extends QueryResultRow = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  await ensureDbReady();
  if (getDbBackendMode() === 'postgres') {
    const res = await getPool().query<T>(sql, params);
    return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
  }
  const pglite = getPglite();
  const res = await pglite.query<T>(sql, params);
  return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
}

export async function queryOne<T extends QueryResultRow = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<T | null> {
  const res = await query<T>(sql, params);
  return res.rows[0] ?? null;
}

export async function execute(sql: string, params: unknown[] = []): Promise<number> {
  const res = await query(sql, params);
  return res.rowCount;
}

export async function withTransaction<T>(
  fn: (tx: DbExecutor) => Promise<T>
): Promise<T> {
  await ensureDbReady();

  if (getDbBackendMode() === 'postgres') {
    const client: PoolClient = await getPool().connect();
    try {
      await client.query('BEGIN');
      const executor: DbExecutor = {
        async query<R extends QueryResultRow = Record<string, unknown>>(
          sql: string,
          params: unknown[] = []
        ) {
          const res = await client.query<R>(sql, params);
          return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
        },
      };
      const result = await fn(executor);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  const pglite = getPglite();
  return pglite.transaction(async (pgTx) => {
    const executor: DbExecutor = {
      async query<R extends QueryResultRow = Record<string, unknown>>(
        sql: string,
        params: unknown[] = []
      ) {
        const res = await pgTx.query<R>(sql, params);
        return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
      },
    };
    return fn(executor);
  });
}

export async function withUserContext<T>(
  userId: string,
  fn: (tx: DbExecutor) => Promise<T>
): Promise<T> {
  return withTransaction(async (tx) => {
    try {
      await tx.query('SAVEPOINT wf13_sp_role');
      await tx.query('SET LOCAL ROLE wf13_app');
      await tx.query('RELEASE SAVEPOINT wf13_sp_role');
    } catch {
      await tx.query('ROLLBACK TO SAVEPOINT wf13_sp_role');
    }
    await tx.query("SELECT set_config('app.current_user_id', $1, true)", [userId]);
    return fn(tx);
  });
}

export async function resetDbForTests(): Promise<void> {
  if (globalThis.__wf13Pglite) {
    await globalThis.__wf13Pglite.close();
    globalThis.__wf13Pglite = undefined;
  }
  globalThis.__wf13DbInitPromise = undefined;
}
