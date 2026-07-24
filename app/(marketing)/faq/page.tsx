import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "FAQ",
  description: "Frequently asked questions about PageTurner AI.",
};

const faqs = [
  {
    question: "What is PageTurner AI?",
    answer:
      "PageTurner AI is a guided platform that helps you plan, write, publish, and launch an ebook. It combines a structured writing workflow with AI assistance and a library of launch resources.",
  },
  {
    question: "Who is it for?",
    answer:
      "Creators, coaches, consultants, entrepreneurs, and first-time authors who want to turn their expertise into a finished, published ebook without getting stuck.",
  },
  {
    question: "How does the Founder Bundle pricing work?",
    answer:
      "The Founder Bundle is a one-time $47 purchase. There is no recurring subscription for founder members.",
  },
  {
    question: "Do I need writing experience?",
    answer:
      "No. The platform walks you through every stage — from clarifying your book idea to structuring chapters — so you always know the next step.",
  },
  {
    question: "Can I export my finished book?",
    answer:
      "Yes. You'll be able to export your manuscript as a formatted DOCX or PDF file, ready for publishing platforms like Amazon KDP.",
  },
  {
    question: "What is the Resource Vault?",
    answer:
      "A protected members-only library that includes an ebook planning workbook, Canva book cover templates, launch and publishing checklists, launch email templates, and a social media launch pack.",
  },
];

export default function FaqPage() {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
        Frequently asked questions
      </h1>
      <dl className="mt-10 flex flex-col gap-8">
        {faqs.map((faq) => (
          <div key={faq.question}>
            <dt className="text-lg font-semibold">{faq.question}</dt>
            <dd className="text-muted-foreground mt-2">{faq.answer}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
