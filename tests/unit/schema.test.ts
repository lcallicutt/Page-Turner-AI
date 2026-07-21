import { describe, expect, it } from "vitest";
import { getTableConfig } from "drizzle-orm/pg-core";

import { projects, resourceProgress, userAccess, users } from "@/db/schema";

describe("database schema", () => {
  it("defines the users table with a unique clerk_user_id", () => {
    const config = getTableConfig(users);
    expect(config.name).toBe("users");
    const columnNames = config.columns.map((c) => c.name);
    expect(columnNames).toEqual(
      expect.arrayContaining([
        "id",
        "clerk_user_id",
        "email",
        "first_name",
        "last_name",
        "created_at",
        "updated_at",
      ]),
    );
    const uniqueIndexes = config.indexes.filter((i) => i.config.unique);
    expect(
      uniqueIndexes.some((i) =>
        i.config.columns.some((c) => "name" in c && c.name === "clerk_user_id"),
      ),
    ).toBe(true);
  });

  it("defines projects with a user_id foreign key and progress tracking", () => {
    const config = getTableConfig(projects);
    expect(config.name).toBe("projects");
    const columnNames = config.columns.map((c) => c.name);
    expect(columnNames).toEqual(
      expect.arrayContaining([
        "id",
        "user_id",
        "title",
        "status",
        "current_stage",
        "progress_percentage",
        "created_at",
        "updated_at",
      ]),
    );
    expect(config.foreignKeys).toHaveLength(1);
  });

  it("defines user_access with one row per user", () => {
    const config = getTableConfig(userAccess);
    expect(config.name).toBe("user_access");
    const columnNames = config.columns.map((c) => c.name);
    expect(columnNames).toEqual(
      expect.arrayContaining([
        "id",
        "user_id",
        "access_level",
        "founder_status",
        "ai_monthly_limit",
        "ai_usage_current_period",
        "access_started_at",
        "access_expires_at",
        "created_at",
        "updated_at",
      ]),
    );
    const uniqueIndexes = config.indexes.filter((i) => i.config.unique);
    expect(uniqueIndexes).toHaveLength(1);
  });

  it("defines resource_progress unique per user and resource", () => {
    const config = getTableConfig(resourceProgress);
    expect(config.name).toBe("resource_progress");
    const columnNames = config.columns.map((c) => c.name);
    expect(columnNames).toEqual(
      expect.arrayContaining([
        "id",
        "user_id",
        "resource_key",
        "status",
        "completion_percentage",
        "completed_at",
        "created_at",
        "updated_at",
      ]),
    );
    const uniqueIndexes = config.indexes.filter((i) => i.config.unique);
    expect(uniqueIndexes).toHaveLength(1);
    expect(uniqueIndexes[0].config.columns).toHaveLength(2);
  });
});
