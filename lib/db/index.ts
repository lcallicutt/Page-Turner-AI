import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { getServerEnv } from "@/lib/env";
import * as schema from "@/db/schema";

export type Database = NeonHttpDatabase<typeof schema>;

let cachedDb: Database | null = null;

/**
 * Lazily create the Drizzle client so that importing this module never
 * requires DATABASE_URL at build time — only at first query.
 */
export function getDb(): Database {
  if (cachedDb) return cachedDb;
  const env = getServerEnv();
  const sql = neon(env.DATABASE_URL);
  cachedDb = drizzle(sql, { schema });
  return cachedDb;
}

export { schema };
