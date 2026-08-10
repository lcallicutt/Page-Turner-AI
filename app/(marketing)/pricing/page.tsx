import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Simple, one-time pricing for the PageTurner AI Founder Bundle.",
};

const included = [
  "Guided ebook planning workflow",
  "Reader avatar and book positioning tools",
  "AI-assisted titles, outlines, and chapters",
  "Version history for every draft",
  "DOCX and PDF export",
  "Resource Vault: workbook, cover pack, checklists, launch emails, and social templates",
  "Founder-level AI usage allowance",
];

export default function PricingPage() {
  const checkoutUrl = process.env.NEXT_PUBLIC_FOUNDER_CHECKOUT_URL;
  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          One price. Everything you need to launch.
        </h1>
        <p className="text-muted-foreground mt-4 text-lg">
          The Founder Bundle is a one-time purchase — no subscription required.
        </p>
      </div>
      <div className="mx-auto mt-12 max-w-md">
        <Card className="border-primary">
          <CardHeader className="text-center">
            <Badge className="mx-auto">Founder Bundle</Badge>
            <CardTitle className="mt-4 text-4xl font-bold">
              $47
              <span className="text-muted-foreground ml-1 text-base font-normal">one time</span>
            </CardTitle>
            <CardDescription>
              Lifetime access to the full ebook creation platform and Resource Vault.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-3">
              {included.map((item) => (
                <li key={item} className="flex items-start gap-2 text-sm">
                  <Check className="text-primary mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </CardContent>
          <CardFooter className="flex-col gap-2">
            {checkoutUrl ? (
              <>
                <Button size="lg" className="w-full" asChild>
                  <a href={checkoutUrl}>Get PageTurner AI — Founder Bundle $47</a>
                </Button>
                <p className="text-muted-foreground text-center text-xs">
                  Secure checkout on Whop. After paying, use the same email here so your
                  purchase connects to your account.
                </p>
              </>
            ) : (
              <>
                <Button size="lg" className="w-full" asChild>
                  <Link href="/sign-up">Get the Founder Bundle</Link>
                </Button>
                <p className="text-muted-foreground text-center text-xs">
                  Checkout is coming soon. Create a free account to be ready at launch.
                </p>
              </>
            )}
          </CardFooter>
        </Card>
      </div>
    </section>
  );
}
