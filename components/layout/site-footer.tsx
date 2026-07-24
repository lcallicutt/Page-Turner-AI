import Link from "next/link";

import { Logo } from "@/components/shared/logo";
import { footerNav } from "@/lib/navigation";

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-2">
          <Logo />
          <p className="text-muted-foreground text-sm">
            Plan, write, publish, and launch your ebook with confidence.
          </p>
        </div>
        <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-6 gap-y-2">
          {footerNav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-muted-foreground hover:text-foreground text-sm transition-colors"
            >
              {item.title}
            </Link>
          ))}
        </nav>
      </div>
      <div className="border-t">
        <div className="text-muted-foreground mx-auto w-full max-w-6xl px-4 py-4 text-xs sm:px-6">
          &copy; {new Date().getFullYear()} PageTurner AI. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
