import type { Metadata } from "next";

import { resources } from "@/lib/resources";
import { ResourceCard } from "@/components/dashboard/resource-card";

export const metadata: Metadata = {
  title: "Resource Vault",
};

export default function ResourcesPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Resource Vault</h1>
        <p className="text-muted-foreground mt-1">
          Your Founder Bundle resources — workbooks, templates, checklists, and launch
          materials, all in one protected place.
        </p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {resources.map((resource) => (
          <ResourceCard key={resource.key} resource={resource} />
        ))}
      </div>
    </div>
  );
}
