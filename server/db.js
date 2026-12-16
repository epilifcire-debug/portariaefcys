import pg from 'pg';

let pool;
export const db = () => (pool ??= new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  max: 8,
  options: '-c search_path=portaria',
}));
export const q = (text, params) => db().query(text, params);

// Transação em nome de um usuário: as funções SQL leem portaria.uid() de app.user_id.
export async function tx(userId, fn) {
  const c = await db().connect();
  try {
    await c.query('BEGIN');
    if (userId) await c.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}
