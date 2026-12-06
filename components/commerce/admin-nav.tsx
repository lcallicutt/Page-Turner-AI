"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/dashboard/admin/commerce", label: "Overview" },
  { href: "/dashboard/admin/commerce/products", label: "Products" },
  { href: "/dashboard/admin/commerce/customers", label: "Customers" },
  { href: "/dashboard/admin/commerce/purchases", label: "Purchases" },
  { href: "/dashboard/admin/commerce/entitlements", label: "Entitlements" },
  { href: "/dashboard/admin/commerce/events", label: "Events" },
  { href: "/dashboard/admin/commerce/reconciliation", label: "Reconciliation" },
];

/** Section navigation for the admin commerce dashboard. */
export function AdminCommerceNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Commerce admin sections" className="overflow-x-auto">
      <ul className="flex w-max gap-1">
        {LINKS.map((link) => {
          const current =
            link.href === "/dashboard/admin/commerce"
              ? pathname === link.href
              : pathname.startsWith(link.href);
          return (
            <li key={link.href}>
              <Link
                href={link.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "block rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
                  current
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
