import type { Metadata } from "next";

import { requireAuth } from "@/lib/auth/require-user";
import { CreateProjectForm } from "@/components/dashboard/create-project-form";

export const metadata: Metadata = {
  title: "Start a New Book",
};

export default async function NewProjectPage() {
  await requireAuth();

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <CreateProjectForm />
    </div>
  );
}
