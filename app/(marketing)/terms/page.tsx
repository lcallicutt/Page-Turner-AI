import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The terms that govern your use of PageTurner AI.",
};

export default function TermsPage() {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">Terms of Service</h1>
      <p className="text-muted-foreground mt-2 text-sm">
        This is placeholder content. Complete terms of service will be published before public
        launch.
      </p>
      <div className="mt-8 flex flex-col gap-6 text-sm leading-6">
        <div>
          <h2 className="text-lg font-semibold">Your account</h2>
          <p className="text-muted-foreground mt-2">
            You are responsible for maintaining the security of your account and for all
            activity that occurs under it.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-semibold">Acceptable use</h2>
          <p className="text-muted-foreground mt-2">
            You agree to use the service only for lawful purposes and in accordance with these
            terms.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-semibold">Your content</h2>
          <p className="text-muted-foreground mt-2">
            You retain ownership of the content you create. You grant us the limited rights
            needed to store and display it back to you as part of the service.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-semibold">Founder Bundle purchase</h2>
          <p className="text-muted-foreground mt-2">
            The PageTurner AI Founder Bundle is a one-time $47 USD purchase of digital software
            access, processed by Whop. It includes the guided ebook journey — planning, writing,
            editing, publishing preparation, and launch planning — and the Resource Vault, for
            as long as the offer terms you purchased under remain in effect. Product features
            may evolve over time.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-semibold">AI usage and fair use</h2>
          <p className="text-muted-foreground mt-2">
            AI features are subject to the usage allowance shown on your account page and to
            fair use. Allowances are finite; we may adjust limits to keep the service
            sustainable, and your current allowance is always visible in the app.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-semibold">Your responsibility for your book</h2>
          <p className="text-muted-foreground mt-2">
            You are responsible for the content of your manuscripts, including accuracy,
            originality, and rights to any material you include. AI output is a draft for your
            review — you decide what is published under your name.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-semibold">No guarantees of outcomes</h2>
          <p className="text-muted-foreground mt-2">
            We do not guarantee acceptance by any publishing platform, nor any level of sales,
            rankings, reviews, or revenue. PageTurner AI prepares and guides; results depend on
            your book and your market.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-semibold">Refunds</h2>
          <p className="text-muted-foreground mt-2">
            Refunds are governed by the published{" "}
            <a className="underline underline-offset-4" href="/refund-policy">
              Refund Policy
            </a>
            . Your created content is never deleted because of a refund or dispute.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-semibold">Changes</h2>
          <p className="text-muted-foreground mt-2">
            We may update these terms from time to time. Material changes will be communicated
            before they take effect.
          </p>
        </div>
      </div>
    </section>
  );
}
