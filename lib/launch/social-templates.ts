/**
 * The Social Media Launch Pack — Resource #6's 30 editable prompts, as
 * data. Each prompt is a starting point the author personalizes; none
 * contains an invented claim, and countdown prompts reference only the
 * author's real launch date.
 */

export const SOCIAL_PACK_VERSION = "social-pack-v1";

export interface SocialPromptTemplate {
  key: string;
  contentType: string;
  title: string;
  prompt: string;
  /** Which campaign type it usually belongs to. */
  campaignType:
    "cover_reveal" | "countdown" | "launch_week" | "launch_day" | "post_launch" | "evergreen";
}

export const SOCIAL_PROMPTS: SocialPromptTemplate[] = [
  {
    key: "announcement",
    contentType: "announcement",
    campaignType: "launch_week",
    title: "Book announcement",
    prompt: "Announce the book: title, who it's for, what it delivers, when it arrives.",
  },
  {
    key: "why-i-wrote",
    contentType: "author_story",
    campaignType: "launch_week",
    title: "Why I wrote this book",
    prompt: "Tell the honest origin story in three short paragraphs.",
  },
  {
    key: "reader-problem",
    contentType: "reader_problem",
    campaignType: "launch_week",
    title: "Reader problem",
    prompt:
      "Describe the problem your reader lives with, in their words. End by naming the book.",
  },
  {
    key: "reader-transformation",
    contentType: "reader_benefit",
    campaignType: "launch_week",
    title: "Reader transformation",
    prompt: "Before and after: what changes for the reader who applies the book.",
  },
  {
    key: "behind-scenes",
    contentType: "behind_the_scenes",
    campaignType: "launch_week",
    title: "Behind the scenes",
    prompt:
      "One real moment from writing the book — a draft photo, a late night, a cut chapter.",
  },
  {
    key: "writing-journey",
    contentType: "author_story",
    campaignType: "launch_week",
    title: "Writing journey",
    prompt: "What writing this book taught you, honestly.",
  },
  {
    key: "cover-reveal",
    contentType: "cover_reveal",
    campaignType: "cover_reveal",
    title: "Cover reveal",
    prompt: "Reveal the cover. One line on why it looks the way it does.",
  },
  {
    key: "title-reveal",
    contentType: "cover_reveal",
    campaignType: "cover_reveal",
    title: "Title reveal",
    prompt: "Reveal the title and what it promises.",
  },
  {
    key: "excerpt",
    contentType: "excerpt",
    campaignType: "launch_week",
    title: "Excerpt",
    prompt: "Share a short passage from the manuscript, verbatim, with one line of setup.",
  },
  {
    key: "quote",
    contentType: "quote",
    campaignType: "evergreen",
    title: "Quote",
    prompt: "One quotable line from the book on a simple graphic.",
  },
  {
    key: "chapter-insight",
    contentType: "education",
    campaignType: "evergreen",
    title: "Chapter insight",
    prompt: "Teach one idea from one chapter in three sentences.",
  },
  {
    key: "myth-truth",
    contentType: "education",
    campaignType: "evergreen",
    title: "Myth versus truth",
    prompt: "A common myth in your field, and what the book says instead.",
  },
  {
    key: "faq",
    contentType: "education",
    campaignType: "launch_week",
    title: "Frequently asked question",
    prompt: "Answer the question readers actually ask before buying.",
  },
  {
    key: "who-for",
    contentType: "reader_benefit",
    campaignType: "launch_week",
    title: "Who this book is for",
    prompt: "Name your reader specifically: role, situation, ambition.",
  },
  {
    key: "who-not-for",
    contentType: "reader_benefit",
    campaignType: "launch_week",
    title: "Who this book is not for",
    prompt: "Be honest about who should skip it. Honesty builds trust.",
  },
  {
    key: "countdown-7",
    contentType: "countdown",
    campaignType: "countdown",
    title: "Countdown: 7 days",
    prompt: "Seven days out: what's coming and one reason to care. Use your real date.",
  },
  {
    key: "countdown-5",
    contentType: "countdown",
    campaignType: "countdown",
    title: "Countdown: 5 days",
    prompt: "Five days out: share one thing the book will change for readers.",
  },
  {
    key: "countdown-3",
    contentType: "countdown",
    campaignType: "countdown",
    title: "Countdown: 3 days",
    prompt: "Three days out: a short excerpt or insight as a taste.",
  },
  {
    key: "countdown-2",
    contentType: "countdown",
    campaignType: "countdown",
    title: "Countdown: 2 days",
    prompt: "Two days out: the story behind one chapter.",
  },
  {
    key: "countdown-1",
    contentType: "countdown",
    campaignType: "countdown",
    title: "Countdown: tomorrow",
    prompt: "Tomorrow: say it plainly, with the link ready.",
  },
  {
    key: "launch-day",
    contentType: "launch_day",
    campaignType: "launch_day",
    title: "Launch day",
    prompt: "It's live. Title, link, who it's for, one clear ask.",
  },
  {
    key: "book-live",
    contentType: "launch_day",
    campaignType: "launch_day",
    title: "Book is live",
    prompt: "A second launch-day angle: thank the people who helped you get here.",
  },
  {
    key: "thank-you",
    contentType: "thank_you",
    campaignType: "post_launch",
    title: "Thank-you",
    prompt: "Thank readers and supporters — specifically, not generically.",
  },
  {
    key: "first-week",
    contentType: "post_launch",
    campaignType: "post_launch",
    title: "First-week reflection",
    prompt: "What launch week was actually like. Honest, not triumphant.",
  },
  {
    key: "review-request",
    contentType: "review_request",
    campaignType: "post_launch",
    title: "Review request",
    prompt:
      "Ask readers for an honest review — whatever they truly thought — and say why it helps.",
  },
  {
    key: "reader-feedback",
    contentType: "post_launch",
    campaignType: "post_launch",
    title: "Reader feedback",
    prompt: "Share a real reader comment (with permission). Never invent one.",
  },
  {
    key: "author-story-2",
    contentType: "author_story",
    campaignType: "evergreen",
    title: "Author story",
    prompt: "The longer version of why this work matters to you.",
  },
  {
    key: "carousel",
    contentType: "education",
    campaignType: "evergreen",
    title: "Educational carousel",
    prompt: "Turn one chapter's key points into a 5–7 slide outline.",
  },
  {
    key: "pinterest-pin",
    contentType: "education",
    campaignType: "evergreen",
    title: "Pinterest pin",
    prompt: "A searchable title and a two-sentence description a reader would search for.",
  },
  {
    key: "evergreen-promo",
    contentType: "evergreen",
    campaignType: "evergreen",
    title: "Evergreen promotion",
    prompt: "A dateless post introducing the book to people who just found you.",
  },
];
