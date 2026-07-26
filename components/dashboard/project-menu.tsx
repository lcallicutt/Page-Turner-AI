"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  Copy,
  ExternalLink,
  MoreVertical,
  Settings,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DeleteProjectDialog } from "@/components/dashboard/delete-project-dialog";
import { archiveProjectAction, duplicateProjectAction } from "@/lib/actions/projects";

export function ProjectMenu({
  projectId,
  title,
  isArchived,
}: {
  projectId: string;
  title: string;
  isArchived: boolean;
}) {
  const router = useRouter();
  const [isPending, setIsPending] = React.useState(false);
  const [showDelete, setShowDelete] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleDuplicate = async () => {
    if (isPending) return;
    setIsPending(true);
    const result = await duplicateProjectAction({ projectId });
    setIsPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  const handleArchive = async () => {
    if (isPending) return;
    setIsPending(true);
    const result = await archiveProjectAction({ projectId });
    setIsPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Actions for ${title}`}>
            <MoreVertical className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => router.push(`/dashboard/projects/${projectId}`)}>
            <ExternalLink className="size-4" aria-hidden="true" />
            Open
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => router.push(`/dashboard/projects/${projectId}/settings`)}
          >
            <Settings className="size-4" aria-hidden="true" />
            Rename &amp; settings
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={handleDuplicate} disabled={isPending}>
            <Copy className="size-4" aria-hidden="true" />
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={handleArchive} disabled={isPending}>
            {isArchived ? (
              <ArchiveRestore className="size-4" aria-hidden="true" />
            ) : (
              <Archive className="size-4" aria-hidden="true" />
            )}
            {isArchived ? "Restore" : "Archive"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setShowDelete(true)}>
            <Trash2 className="size-4" aria-hidden="true" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}

      <DeleteProjectDialog
        projectId={projectId}
        title={title}
        open={showDelete}
        onOpenChange={setShowDelete}
        onDeleted={() => router.refresh()}
      />
    </>
  );
}
