import Link from "next/link";
import { BookOpenText } from "lucide-react";
import { cn } from "@/lib/utils";

export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link
      href={href}
      className={cn("flex items-center gap-2 font-semibold tracking-tight", className)}
    >
      <BookOpenText className="size-5" aria-hidden="true" />
      <span>PageTurner AI</span>
    </Link>
  );
}
