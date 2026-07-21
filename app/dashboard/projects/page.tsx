import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "My Books",
};

export default function ProjectsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Books</h1>
          <p className="text-muted-foreground mt-1">All of your ebook projects in one place.</p>
        </div>
        <Button asChild>
          <Link href="/dashboard/projects/new">
            <Plus className="size-4" aria-hidden="true" />
            Start a New Book
          </Link>
        </Button>
      </div>

      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-16 text-center">
          <BookOpen className="text-muted-foreground size-10" aria-hidden="true" />
          <div>
            <p className="font-medium">No books yet</p>
            <p className="text-muted-foreground mt-1 text-sm">
              Your first book is one click away. The guided writing workflow arrives in Phase 2.
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link href="/dashboard/projects/new">Start a New Book</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
