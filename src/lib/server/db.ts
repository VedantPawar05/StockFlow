import { Pool, PoolClient, QueryResult, QueryResultRow, types } from 'pg';

// Keep PostgreSQL DATE (OID 1082) as exact 'YYYY-MM-DD' strings to prevent UTC timezone shifts
types.setTypeParser(1082, (val: string) => val);
// Parse PostgreSQL NUMERIC/DECIMAL (OID 1700) into JavaScript numbers
types.setTypeParser(1700, (val: string) => parseFloat(val));

const globalForPg = globalThis as unknown as {
  stockflowPgPool?: Pool;
};

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL environment variable is not set. Configure PostgreSQL connection in .env.local.'
    );
  }

  const useSsl =
    process.env.DATABASE_SSL === 'true' ||
    connectionString.includes('sslmode=require');

  const pool = new Pool({
    connectionString,
    max: Number(process.env.PG_POOL_MAX || 15),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
  });

  pool.on('error', (err) => {
    console.error('[PostgreSQL Pool Error]', err.message);
  });

  return pool;
}

export function getPool(): Pool {
  if (!globalForPg.stockflowPgPool) {
    globalForPg.stockflowPgPool = createPool();
  }
  return globalForPg.stockflowPgPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (globalForPg.stockflowPgPool) {
    await globalForPg.stockflowPgPool.end();
    globalForPg.stockflowPgPool = undefined;
  }
}
