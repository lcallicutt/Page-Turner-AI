import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./db/schema",
  out: "./db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    // drizzle-kit only needs a real connection for migrate/studio/push;
    // `generate` works offline against the schema files.
    url: process.env.DATABASE_URL ?? "",
  },
  verbose: true,
  strict: true,
});
