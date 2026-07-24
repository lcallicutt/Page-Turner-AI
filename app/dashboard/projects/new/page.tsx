import type { Metadata } from "next";
import Link from "next/link";
import { Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Start a New Book",
};

export default function NewProjectPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Start a New Book</h1>
        <p className="text-muted-foreground mt-1">
          The guided ebook creation workflow is on its way.
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-16 text-center">
          <Sparkles className="text-primary size-10" aria-hidden="true" />
          <Badge variant="secondary">Coming in Phase 2</Badge>
          <p className="text-muted-foreground max-w-md text-sm">
            Soon you&apos;ll define your book vision, develop your reader avatar, position your
            book, and generate titles, outlines, and chapters — all from here.
          </p>
          <Button variant="outline" asChild>
            <Link href="/dashboard">Back to overview</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
