import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { dashboardNav, footerNav, marketingNav } from "@/lib/navigation";
import { resources } from "@/lib/resources";
import { SiteFooter } from "@/components/layout/site-footer";

describe("navigation configuration", () => {
  it("includes all public marketing links", () => {
    const hrefs = marketingNav.map((item) => item.href);
    expect(hrefs).toEqual(["/features", "/pricing", "/faq"]);
  });

  it("includes all dashboard sections", () => {
    const hrefs = dashboardNav.map((item) => item.href);
    expect(hrefs).toEqual([
      "/dashboard",
      "/dashboard/projects",
      "/dashboard/resources",
      "/dashboard/account",
    ]);
  });

  it("links to privacy and terms in the footer", () => {
    const hrefs = footerNav.map((item) => item.href);
    expect(hrefs).toContain("/privacy");
    expect(hrefs).toContain("/terms");
  });
});

describe("SiteFooter", () => {
  it("renders every footer navigation link", () => {
    render(<SiteFooter />);
    for (const item of footerNav) {
      const link = screen.getByRole("link", { name: item.title });
      expect(link).toHaveAttribute("href", item.href);
    }
  });
});

describe("resource vault definitions", () => {
  it("defines exactly the six Founder Bundle resources", () => {
    expect(resources.map((r) => r.key)).toEqual([
      "ebook-planning-workbook",
      "canva-book-cover-pack",
      "ebook-launch-checklist",
      "kdp-publishing-checklist",
      "email-launch-swipe-file",
      "social-media-launch-pack",
    ]);
  });
});
