import { describe, expect, it } from "vitest";

import {
  LAUNCH_WEIGHTS,
  EMPTY_LAUNCH_PROGRESS,
  calculateLaunchCompletion,
  isReadyToLaunch,
  nextLaunchAction,
  type LaunchProgressState,
} from "@/lib/launch/readiness";
import {
  LAUNCH_TASK_DEFINITIONS,
  STAGE_OFFSETS,
  dueDateFor,
  milestoneDefinitionsForType,
  taskDefinitionsForType,
} from "@/lib/launch/timeline-templates";
import { checkReviewRequestText, checkSubjectLine } from "@/lib/launch/content-checks";
import { SEVEN_EMAIL_SEQUENCE } from "@/lib/launch/email-templates";
import { SOCIAL_PROMPTS } from "@/lib/launch/social-templates";
import {
  coverRevealOutputSchema,
  emailCampaignOutputSchema,
  emailMessageOutputSchema,
  launchStrategySchema,
  outreachOutputSchema,
  retrospectiveOutputSchema,
  reviewRequestOutputSchema,
  socialCampaignOutputSchema,
  socialPostOutputSchema,
  subjectLinesSchema,
} from "@/lib/ai/schemas/launch";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { EMPTY_AI_PROGRESS, LAUNCH_POINTS, calculateAiPoints } from "@/lib/planning/progress";

/** A journey with every always-applicable component done and no channels. */
const minimalDone: LaunchProgressState = {
  ...EMPTY_LAUNCH_PROGRESS,
  strategySelected: true,
  timelineCreated: true,
  checklistInitialized: true,
  bookListingReady: true,
  assetsReady: true,
  outreachApplicable: true,
  outreachPrepared: true,
  launchDayComplete: true,
  postLaunchComplete: true,
  resultsRecorded: true,
  retrospectiveCompleted: true,
};

describe("launch readiness model", () => {
  it("weights sum to exactly 100", () => {
    const total = Object.values(LAUNCH_WEIGHTS).reduce((sum, weight) => sum + weight, 0);
    expect(total).toBe(100);
  });

  it("is zero before anything happens", () => {
    expect(calculateLaunchCompletion(EMPTY_LAUNCH_PROGRESS)).toBe(0);
  });

  it("an email-only launch reaches 100% of its own journey without social", () => {
    const emailOnly: LaunchProgressState = {
      ...minimalDone,
      emailApplicable: true,
      emailPrepared: true,
      socialApplicable: false,
      socialPrepared: false,
    };
    expect(calculateLaunchCompletion(emailOnly)).toBe(1);
  });

  it("a social-only launch reaches 100% without email", () => {
    const socialOnly: LaunchProgressState = {
      ...minimalDone,
      socialApplicable: true,
      socialPrepared: true,
    };
    expect(calculateLaunchCompletion(socialOnly)).toBe(1);
  });

  it("a minimal launch (no channels) reaches 100% through the essentials", () => {
    expect(calculateLaunchCompletion(minimalDone)).toBe(1);
  });

  it("a selected channel left unprepared holds completion below 100%", () => {
    const emailPending: LaunchProgressState = {
      ...minimalDone,
      emailApplicable: true,
      emailPrepared: false,
    };
    expect(calculateLaunchCompletion(emailPending)).toBeLessThan(1);
  });

  it("an applicable channel's weight counts toward the denominator only when selected", () => {
    // The same done-set scores lower when a new channel becomes applicable.
    const withoutSocial = calculateLaunchCompletion({
      ...EMPTY_LAUNCH_PROGRESS,
      strategySelected: true,
      outreachApplicable: true,
    });
    const withSocial = calculateLaunchCompletion({
      ...EMPTY_LAUNCH_PROGRESS,
      strategySelected: true,
      outreachApplicable: true,
      socialApplicable: true,
    });
    expect(withSocial).toBeLessThan(withoutSocial);
  });
});

describe("ready to launch", () => {
  const readyState: LaunchProgressState = {
    ...minimalDone,
    launchDayComplete: false,
    postLaunchComplete: false,
    resultsRecorded: false,
    retrospectiveCompleted: false,
  };
  const base = {
    state: readyState,
    blockingFindingsCount: 0,
    primaryLinkPresent: true,
    launchDateOrEvergreen: true,
  };

  it("is ready when required areas are done and nothing blocks", () => {
    expect(isReadyToLaunch(base)).toBe(true);
  });

  it("post-launch work is not required to be ready", () => {
    expect(readyState.postLaunchComplete).toBe(false);
    expect(isReadyToLaunch(base)).toBe(true);
  });

  it("an open blocking manuscript finding prevents readiness", () => {
    expect(isReadyToLaunch({ ...base, blockingFindingsCount: 1 })).toBe(false);
  });

  it("a missing primary link prevents readiness", () => {
    expect(isReadyToLaunch({ ...base, primaryLinkPresent: false })).toBe(false);
  });

  it("no launch date blocks readiness unless the strategy is evergreen", () => {
    expect(isReadyToLaunch({ ...base, launchDateOrEvergreen: false })).toBe(false);
  });

  it("a selected but unprepared channel prevents readiness; an unselected one never does", () => {
    expect(
      isReadyToLaunch({
        ...base,
        state: { ...readyState, emailApplicable: true, emailPrepared: false },
      }),
    ).toBe(false);
    expect(
      isReadyToLaunch({
        ...base,
        state: { ...readyState, emailApplicable: false, emailPrepared: false },
      }),
    ).toBe(true);
  });
});

describe("next launch action priority", () => {
  const inputs = {
    blockingFindingsCount: 0,
    publishingReadyForUpload: true,
    bookLive: false,
    primaryLinkPresent: true,
  };

  it("blocking manuscript findings pre-empt everything", () => {
    expect(
      nextLaunchAction(minimalDone, "/p", { ...inputs, blockingFindingsCount: 2 }).href,
    ).toMatch(/manuscript\/findings/);
  });

  it("publishing gaps pre-empt launch content work when the book is not live", () => {
    expect(
      nextLaunchAction(EMPTY_LAUNCH_PROGRESS, "/p", {
        ...inputs,
        publishingReadyForUpload: false,
      }).href,
    ).toMatch(/publishing\/readiness/);
    // A live book has passed publishing — no publishing detour.
    expect(
      nextLaunchAction(EMPTY_LAUNCH_PROGRESS, "/p", {
        ...inputs,
        publishingReadyForUpload: false,
        bookLive: true,
      }).href,
    ).toMatch(/launch\/strategy/);
  });

  it("walks the journey in order", () => {
    expect(nextLaunchAction(EMPTY_LAUNCH_PROGRESS, "/p", inputs).href).toMatch(/strategy/);
    const withStrategy: LaunchProgressState = {
      ...EMPTY_LAUNCH_PROGRESS,
      strategySelected: true,
    };
    expect(nextLaunchAction(withStrategy, "/p", inputs).href).toMatch(/timeline/);
    expect(nextLaunchAction(minimalDone, "/p", inputs).label).toMatch(/complete/i);
  });

  it("recommends only selected channels", () => {
    const state: LaunchProgressState = {
      ...minimalDone,
      launchDayComplete: false,
      emailApplicable: false,
      socialApplicable: true,
      socialPrepared: false,
    };
    const action = nextLaunchAction(state, "/p", inputs);
    expect(action.href).toMatch(/social/);
  });
});

describe("timeline templates", () => {
  it("template keys are unique", () => {
    const keys = LAUNCH_TASK_DEFINITIONS.map((definition) => definition.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("evergreen plans exclude countdown and launch-day stage tasks", () => {
    const evergreen = taskDefinitionsForType("evergreen");
    expect(evergreen.some((definition) => definition.stage === "countdown")).toBe(false);
    expect(evergreen.some((definition) => definition.stage === "launch_day")).toBe(false);
    expect(evergreen.length).toBeGreaterThan(0);
  });

  it("same-day plans exclude countdown tasks but keep launch day", () => {
    const sameDay = taskDefinitionsForType("same_day");
    expect(sameDay.some((definition) => definition.stage === "countdown")).toBe(false);
    expect(sameDay.some((definition) => definition.stage === "launch_day")).toBe(true);
  });

  it("timed plans include countdown work; offsets are ordered sensibly", () => {
    for (const type of ["30_day", "14_day", "7_day"] as const) {
      expect(taskDefinitionsForType(type).some((d) => d.stage === "countdown")).toBe(true);
      const offsets = STAGE_OFFSETS[type];
      expect(offsets.foundation!).toBeLessThan(offsets.countdown!);
      expect(offsets.countdown!).toBeLessThan(0);
      expect(offsets.launch_day).toBe(0);
      expect(offsets.follow_up!).toBeGreaterThan(0);
    }
  });

  it("custom plans still seed the essential launch-day and follow-up core", () => {
    const custom = taskDefinitionsForType("custom");
    expect(custom.some((definition) => definition.section === "launch-day")).toBe(true);
    expect(custom.some((definition) => definition.section === "post-launch")).toBe(true);
    expect(custom.some((definition) => definition.section === "book-listing")).toBe(true);
  });

  it("milestones follow the same stage gating", () => {
    const evergreen = milestoneDefinitionsForType("evergreen");
    expect(evergreen.some((definition) => definition.key === "launch_day")).toBe(false);
    const timed = milestoneDefinitionsForType("30_day");
    expect(timed.some((definition) => definition.key === "launch_day")).toBe(true);
  });

  it("due dates derive deterministically in the launch time zone", () => {
    const anchor = new Date("2026-09-15T20:00:00.000Z");
    const launchDay = dueDateFor(anchor, 0, "America/New_York");
    // 20:00 UTC on Sep 15 is Sep 15 in New York; due at ~09:00 local.
    expect(launchDay.toISOString()).toBe("2026-09-15T13:00:00.000Z");
    const minusSeven = dueDateFor(anchor, -7, "America/New_York");
    expect(minusSeven.toISOString()).toBe("2026-09-08T13:00:00.000Z");
    // The same instant is already Sep 16 in Tokyo.
    const tokyo = dueDateFor(anchor, 0, "Asia/Tokyo");
    expect(tokyo.toISOString()).toBe("2026-09-16T00:00:00.000Z");
  });

  it("an invalid time zone falls back to UTC instead of throwing", () => {
    const anchor = new Date("2026-09-15T20:00:00.000Z");
    expect(dueDateFor(anchor, 0, "Not/AZone").toISOString()).toBe("2026-09-15T09:00:00.000Z");
  });
});

describe("honest review-request checks", () => {
  it("flags positive-review, five-star, rewards, conditions, and supplied text", () => {
    const codes = (text: string) => checkReviewRequestText(text).map((flag) => flag.code);
    expect(codes("Please leave a positive review")).toContain("positive-review");
    expect(codes("Give us a five-star review")).toContain("five-star");
    expect(codes("A 5 star rating would help")).toContain("five-star");
    expect(codes("Leave a review in exchange for a free gift")).toContain("reward");
    expect(codes("If you enjoyed the book, please review it")).toContain("conditional");
    expect(codes("You can say: this book changed my life. Paste this review!")).toContain(
      "supplied-text",
    );
  });

  it("passes an honest, unconditional request", () => {
    expect(
      checkReviewRequestText(
        "If you've read the book, an honest review — whatever you truly thought — helps other readers decide.",
      ),
    ).toEqual([]);
  });
});

describe("subject-line checks", () => {
  it("flags shouting, spam phrasing, fake urgency, and placeholders", () => {
    const codes = (subject: string) => checkSubjectLine(subject).map((flag) => flag.code);
    expect(codes("BUY MY BOOK TODAY PLEASE")).toContain("capitalization");
    expect(codes("It's here!!!")).toContain("punctuation");
    expect(codes("Launching on [AUTHOR: date]")).toContain("placeholder");
    expect(codes("Last chance to buy")).toContain("urgency");
    expect(codes("Re: your order")).toContain("fake-thread");
    expect(codes("100% free guaranteed results")).toContain("spam-phrase");
  });

  it("passes an ordinary honest subject line", () => {
    expect(checkSubjectLine("The book is here")).toEqual([]);
  });
});

describe("launch content templates", () => {
  it("the seven-email sequence is seven messages with unique keys", () => {
    expect(SEVEN_EMAIL_SEQUENCE).toHaveLength(7);
    const keys = SEVEN_EMAIL_SEQUENCE.map((template) => template.messageKey);
    expect(new Set(keys).size).toBe(7);
    expect(SEVEN_EMAIL_SEQUENCE.map((template) => template.sequenceNumber)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
  });

  it("the social pack has 30 unique prompts", () => {
    expect(SOCIAL_PROMPTS).toHaveLength(30);
    const keys = SOCIAL_PROMPTS.map((prompt) => prompt.key);
    expect(new Set(keys).size).toBe(30);
  });

  it("no template fabricates status or urgency", () => {
    const text = [
      ...SEVEN_EMAIL_SEQUENCE.map((t) => `${t.subjectStarter} ${t.bodyStarter}`),
      ...SOCIAL_PROMPTS.map((p) => `${p.title} ${p.prompt}`),
    ]
      .join(" ")
      .toLowerCase();
    expect(text).not.toMatch(/bestseller|#1|guarantee|last chance|selling fast/);
    // Review asks are honest ones.
    expect(text).not.toMatch(/positive review|five[- ]star/);
  });
});

describe("launch mock fixtures validate against their schemas and stay honest", () => {
  const provider = createMockProvider();
  const cases = [
    ["launch-strategy", launchStrategySchema],
    ["launch-email-campaign", emailCampaignOutputSchema],
    ["launch-email-message", emailMessageOutputSchema],
    ["launch-email-revision", emailMessageOutputSchema],
    ["launch-subject-lines", subjectLinesSchema],
    ["launch-social-campaign", socialCampaignOutputSchema],
    ["launch-social-post", socialPostOutputSchema],
    ["launch-platform-adaptation", socialPostOutputSchema],
    ["launch-cover-reveal", coverRevealOutputSchema],
    ["launch-outreach", outreachOutputSchema],
    ["launch-review-request", reviewRequestOutputSchema],
    ["launch-retrospective", retrospectiveOutputSchema],
  ] as const;

  for (const [kind, schema] of cases) {
    it(`${kind} fixture parses`, async () => {
      const result = await provider.generateStructured({
        kind,
        schema,
        system: "s",
        user: "u",
        promptVersion: "test",
      } as never);
      const text = JSON.stringify(result.output).toLowerCase();
      // No fabricated momentum anywhere in the mocks.
      expect(text).not.toMatch(/bestseller|guaranteed|sold \d|copies sold|amazon #/);
      expect(text).not.toMatch(/five[- ]star|positive review/);
    });
  }

  it("the review-request fixture asks for an honest review and carries risk flags", async () => {
    const result = await provider.generateStructured({
      kind: "launch-review-request",
      schema: reviewRequestOutputSchema,
      system: "s",
      user: "u",
      promptVersion: "test",
    } as never);
    const output = result.output as { request_text: string; risk_flags: string[] };
    expect(output.request_text.toLowerCase()).toContain("honest");
    expect(checkReviewRequestText(output.request_text)).toEqual([]);
    expect(output.risk_flags.length).toBeGreaterThan(0);
  });
});

describe("overall project progress reaches 100 through launch", () => {
  it("launch completion contributes the final LAUNCH_POINTS", () => {
    const before = calculateAiPoints({ ...EMPTY_AI_PROGRESS });
    const after = calculateAiPoints({ ...EMPTY_AI_PROGRESS, launchCompletion: 1 });
    expect(after - before).toBe(LAUNCH_POINTS);
  });

  it("a full journey scores 80 AI points (planning supplies the other 20)", () => {
    expect(
      calculateAiPoints({
        positioningAccepted: true,
        titleSelected: true,
        outlineStatus: "approved",
        writingCompletion: 1,
        editingCompletion: 1,
        publishingCompletion: 1,
        launchCompletion: 1,
      }),
    ).toBe(80);
  });

  it("launch completion is clamped, never trusted", () => {
    expect(calculateAiPoints({ ...EMPTY_AI_PROGRESS, launchCompletion: 5 })).toBe(
      LAUNCH_POINTS,
    );
    expect(calculateAiPoints({ ...EMPTY_AI_PROGRESS, launchCompletion: -3 })).toBe(0);
  });
});
