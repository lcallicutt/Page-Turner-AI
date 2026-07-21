import type { Metadata } from "next";
import {
  BookOpenCheck,
  FileDown,
  Layers,
  Lightbulb,
  Library,
  PenLine,
  Target,
  Users,
} from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Features",
  description: "Everything PageTurner AI gives you to plan, write, and launch your ebook.",
};

const features = [
  {
    icon: Lightbulb,
    title: "Guided Book Planning",
    description:
      "A step-by-step planning flow that turns your idea into a clear book vision, so you always know what you're writing and why.",
  },
  {
    icon: Users,
    title: "Reader Avatar Development",
    description:
      "Define exactly who your book is for — their goals, struggles, and language — so every chapter speaks directly to your reader.",
  },
  {
    icon: Target,
    title: "Book Positioning",
    description:
      "Sharpen what makes your book different and worth reading before you invest weeks in writing.",
  },
  {
    icon: PenLine,
    title: "Titles, Outlines, and Chapters",
    description:
      "Generate title options, build a chapter-by-chapter outline, and draft chapters with AI assistance you can edit and refine.",
  },
  {
    icon: Layers,
    title: "Version History",
    description:
      "Every draft and revision is kept, so you can compare versions and restore earlier work at any time.",
  },
  {
    icon: FileDown,
    title: "DOCX and PDF Export",
    description:
      "Export your finished manuscript as a formatted DOCX or PDF, ready for publishing platforms and editors.",
  },
  {
    icon: Library,
    title: "Resource Vault",
    description:
      "A protected library of launch resources: planning workbook, cover templates, publishing checklists, launch emails, and social templates.",
  },
  {
    icon: BookOpenCheck,
    title: "Progress Tracking",
    description:
      "See exactly where each book stands — from first idea to launched — with clear stage and progress tracking.",
  },
];

export default function FeaturesPage() {
  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Everything you need to go from idea to launched ebook
        </h1>
        <p className="text-muted-foreground mt-4 text-lg">
          PageTurner AI combines a guided writing workflow with the launch resources first-time
          authors usually have to hunt down on their own.
        </p>
      </div>
      <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {features.map((feature) => (
          <Card key={feature.title}>
            <CardHeader>
              <feature.icon className="text-primary size-6" aria-hidden="true" />
              <CardTitle className="mt-2 text-base">{feature.title}</CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground text-sm">
              {feature.description}
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
