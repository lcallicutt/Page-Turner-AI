import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import ws from "ws";
import { getServerEnv } from "@/lib/env";
import * as schema from "@/db/schema";

/**
 * Neon over WebSocket (`Pool`), not the HTTP driver.
 *
 * This app depends on interactive transactions — project creation, project
 * duplication, chapter-plan replacement, planning completion, and outline
 * versioning all wrap multiple statements in `db.transaction`. The HTTP
 * driver cannot open one: `drizzle-orm/neon-http` throws
 * "No transactions support in neon-http driver" as soon as a transaction
 * starts, so every one of those flows fails at runtime. The Pool driver
 * speaks the Postgres wire protocol over a WebSocket and supports them.
 *
 * `ws` is used instead of the platform's global WebSocket because
 * `@neondatabase/serverless` has no fallback to `globalThis.WebSocket` — it
 * silently declines to open a socket when `webSocketConstructor` is unset.
 * Supplying it explicitly keeps correctness independent of the deployed
 * Node version.
 */
neonConfig.webSocketConstructor = ws;

export type Database = NeonDatabase<typeof schema>;

/**
 * Either the pooled client or an open transaction. Query helpers accept
 * this so a caller that needs several reads and writes to be atomic can
 * pass its transaction down instead of the helper silently opening its own
 * connection outside the caller's isolation.
 */
export type DbExecutor = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

let cachedPool: Pool | null = null;
let cachedDb: Database | null = null;

/**
 * Lazily create the Drizzle client so that importing this module never
 * requires DATABASE_URL at build time — only at first query.
 *
 * One pool per server instance, reused across requests. `DATABASE_URL`
 * should point at Neon's **pooled** endpoint (see docs/database.md) so the
 * connection fan-out is owned by Neon's pooler rather than by each
 * serverless instance; `max` is therefore deliberately small.
 */
export function getDb(): Database {
  if (cachedDb) return cachedDb;
  const env = getServerEnv();
  cachedPool = new Pool({ connectionString: env.DATABASE_URL, max: 5 });
  cachedDb = drizzle(cachedPool, { schema });
  return cachedDb;
}

export { schema };
