import type { Metadata } from "next";
import Link from "next/link";
import { UserProfile } from "@clerk/nextjs";
import { Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Account",
};

export default function AccountPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Account</h1>
          <p className="text-muted-foreground mt-1">
            Manage your profile, email, and security settings.
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href="/dashboard/account/usage">
            <Sparkles className="size-4" aria-hidden="true" />
            AI usage
          </Link>
        </Button>
      </div>
      <UserProfile
        routing="hash"
        appearance={{
          elements: {
            rootBox: "w-full",
            cardBox: "w-full shadow-none border",
          },
        }}
      />
    </div>
  );
}
