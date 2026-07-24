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
