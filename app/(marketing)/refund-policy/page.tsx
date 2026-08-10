import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Refund Policy",
  description: "How refunds work for PageTurner AI purchases.",
};

/**
 * Plain-language refund policy. The refund WINDOW and conditions are a
 * business decision that is deliberately not encoded anywhere in the
 * application — this page is the single place the published policy
 * lives, and the sections marked for review must be finalized by the
 * business before commercial launch (docs/phase-8-commerce-entitlements.md).
 */
export default function RefundPolicyPage() {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">Refund Policy</h1>
      <p className="text-muted-foreground mt-2 text-sm">
        Draft for review: the final refund window and conditions will be published here before
        public launch.
      </p>
      <div className="mt-8 flex flex-col gap-6 text-sm leading-6">
        <div>
          <h2 className="text-lg font-semibold">Digital product</h2>
          <p className="text-muted-foreground mt-2">
            The PageTurner AI Founder Bundle is a one-time purchase of digital software access,
            processed by Whop. Because access begins immediately, refunds are handled according
            to the published policy on this page rather than automatically.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-semibold">Requesting a refund</h2>
          <p className="text-muted-foreground mt-2">
            Contact us through your Whop purchase page with your receipt. Requests are reviewed
            individually and processed through Whop, the payment platform for your purchase.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-semibold">What happens to your access</h2>
          <p className="text-muted-foreground mt-2">
            If a full refund is issued, access to paid features ends. Your writing is yours:
            books, manuscripts, and exports you created are never deleted because of a refund,
            and you may export your work before access ends.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-semibold">Refund window</h2>
          <p className="text-muted-foreground mt-2">
            [FOR BUSINESS REVIEW — the specific refund window and any usage conditions will be
            stated here before launch. No window is promised until this section is finalized.]
          </p>
        </div>
        <div>
          <h2 className="text-lg font-semibold">Disputes</h2>
          <p className="text-muted-foreground mt-2">
            If you dispute a charge with your bank, access may be suspended while the dispute is
            reviewed, and restored if it resolves in your favor. Your created content remains
            intact throughout.
          </p>
        </div>
      </div>
    </section>
  );
}
