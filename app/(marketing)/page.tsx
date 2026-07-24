import Link from "next/link";
import { ArrowRight, BookOpenCheck, Compass, Rocket } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const highlights = [
  {
    icon: Compass,
    title: "Plan with clarity",
    description:
      "Define your book's vision, ideal reader, and positioning before you write a single chapter.",
  },
  {
    icon: BookOpenCheck,
    title: "Write with guidance",
    description:
      "Move from outline to finished chapters with a structured, step-by-step writing workflow.",
  },
  {
    icon: Rocket,
    title: "Launch with confidence",
    description:
      "Publishing checklists, launch emails, and promotion templates take you from draft to launch day.",
  },
];

export default function HomePage() {
  return (
    <>
      <section className="mx-auto flex w-full max-w-6xl flex-col items-center gap-6 px-4 py-24 text-center sm:px-6">
        <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
          Turn your expertise into a finished ebook
        </h1>
        <p className="text-muted-foreground max-w-2xl text-lg">
          PageTurner AI guides creators, coaches, consultants, and first-time authors through
          planning, writing, publishing, and launching an ebook — one clear step at a time.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button size="lg" asChild>
            <Link href="/sign-up">
              Get Started
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/features">Explore Features</Link>
          </Button>
        </div>
      </section>

      <section className="border-t">
        <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-16 sm:px-6 md:grid-cols-3">
          {highlights.map((item) => (
            <Card key={item.title}>
              <CardHeader>
                <item.icon className="text-primary size-6" aria-hidden="true" />
                <CardTitle className="mt-2">{item.title}</CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-sm">
                {item.description}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </>
  );
}
