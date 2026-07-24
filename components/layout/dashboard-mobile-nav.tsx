"use client";

import * as React from "react";
import { Menu, LogOut } from "lucide-react";
import { SignOutButton } from "@clerk/nextjs";

import { Logo } from "@/components/shared/logo";
import { DashboardNav } from "@/components/layout/dashboard-nav";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

export function DashboardMobileNav() {
  const [open, setOpen] = React.useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild className="lg:hidden">
        <Button variant="ghost" size="icon" aria-label="Open navigation menu">
          <Menu className="size-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left">
        <SheetHeader>
          <SheetTitle>
            <Logo href="/dashboard" />
          </SheetTitle>
        </SheetHeader>
        <div className="flex flex-1 flex-col justify-between px-4 pb-4">
          <DashboardNav onNavigate={() => setOpen(false)} />
          <SignOutButton redirectUrl="/">
            <Button
              variant="ghost"
              className="text-muted-foreground w-full justify-start gap-3"
            >
              <LogOut className="size-4" aria-hidden="true" />
              Sign Out
            </Button>
          </SignOutButton>
        </div>
      </SheetContent>
    </Sheet>
  );
}
