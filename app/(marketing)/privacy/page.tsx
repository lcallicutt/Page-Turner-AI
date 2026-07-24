import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How PageTurner AI collects, uses, and protects your information.",
};

export default function PrivacyPage() {
  return (
    <section className="prose prose-neutral dark:prose-invert mx-auto w-full max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">Privacy Policy</h1>
      <p className="text-muted-foreground mt-2 text-sm">
        This is placeholder content. A complete privacy policy will be published before public
        launch.
      </p>
      <div className="mt-8 flex flex-col gap-6 text-sm leading-6">
        <div>
          <h2 className="text-lg font-semibold">Information we collect</h2>
          <p className="text-muted-foreground mt-2">
            We collect the account information you provide when you sign up (such as your name
            and email address) and the content you create inside the product.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-semibold">How we use your information</h2>
          <p className="text-muted-foreground mt-2">
            Your information is used to operate the service, provide support, and improve the
            product. We do not sell your personal information.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-semibold">Your content</h2>
          <p className="text-muted-foreground mt-2">
            The books and materials you create belong to you. We store them so you can access
            and edit them from your account.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-semibold">Contact</h2>
          <p className="text-muted-foreground mt-2">
            Questions about this policy can be sent to the support contact published on this
            site.
          </p>
        </div>
      </div>
    </section>
  );
}
