import type { Metadata } from "next";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { getLatestPlanningProgress } from "@/lib/db/queries";
import { logSafely } from "@/lib/actions/action-result";
import { PLANNING_WORKBOOK_KEY, resources } from "@/lib/resources";
import { ResourceCard } from "@/components/dashboard/resource-card";

export const metadata: Metadata = {
  title: "Resource Vault",
};

export default async function ResourcesPage() {
  await requireAuth();
  const userId = await getCurrentUserId();

  // The planning workbook is a live application experience, so its card
  // reflects real progress rather than a static placeholder.
  let workbookProgress = 0;
  if (userId) {
    try {
      workbookProgress = await getLatestPlanningProgress(userId);
    } catch (error) {
      logSafely("resource-vault", error);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Resource Vault</h1>
        <p className="text-muted-foreground mt-1">
          Your Founder Bundle resources — workbooks, templates, checklists, and launch
          materials, all in one protected place.
        </p>
      </div>

      <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {resources.map((resource) => {
          const isWorkbook = resource.key === PLANNING_WORKBOOK_KEY;
          return (
            <li key={resource.key}>
              <ResourceCard
                resource={resource}
                progress={isWorkbook ? workbookProgress : undefined}
                progressLabel={
                  isWorkbook
                    ? workbookProgress === 0
                      ? "Not started"
                      : `Latest book ${workbookProgress}% planned`
                    : undefined
                }
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
