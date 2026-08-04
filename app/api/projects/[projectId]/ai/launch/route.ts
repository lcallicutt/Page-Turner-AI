import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  backMatterItems,
  emailCampaigns,
  emailMessages,
  launchMetrics,
  launchRetrospectives,
  manuscripts,
  outreachMessages,
  socialCampaigns,
  socialPosts,
} from "@/db/schema";
import { findOwnedProjectWithPlan } from "@/lib/db/projects";
import { richTextToPlainText, sanitizeRichText } from "@/lib/manuscript/rich-text";
import { runStructuredGeneration } from "@/lib/ai/generation-service";
import {
  LAUNCH_PROMPT_VERSIONS,
  buildCoverRevealPrompt,
  buildEmailCampaignPrompt,
  buildEmailMessagePrompt,
  buildLaunchStrategyPrompt,
  buildOutreachPrompt,
  buildRetrospectivePrompt,
  buildReviewRequestPrompt,
  buildSocialCampaignPrompt,
  buildSocialPostPrompt,
  buildSubjectLinesPrompt,
  type LaunchBookContext,
} from "@/lib/ai/prompts/launch";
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
import { findLaunchProfile } from "@/lib/launch/launch-service";
import { checkReviewRequestText, checkSubjectLine } from "@/lib/launch/content-checks";
import { launchAiSchema } from "@/lib/validations/launch";
import { generationFailure, handleGeneration } from "../shared";

/**
 * The launch AI tools, behind the shared generation gateway (usage
 * accounting, duplicate-request lock, error mapping).
 *
 * Boundaries that hold on every tool:
 * - Output is advice. Drafts persist as *drafts* the author must review
 *   and approve; several tools persist nothing at all.
 * - Strategy recommendations never overwrite the saved strategy.
 * - No contact's name, email, or handle enters a prompt — outreach
 *   prompts receive at most a contact type and relationship context.
 * - Deterministic safeguards (subject-line and review-request checks)
 *   run on top of AI output; nothing here marks tasks complete, changes
 *   launch status, or sends anything.
 * - Manual preparation works when this route is unavailable.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return generationFailure("That request could not be read.", 400);
  }
  const parsed = launchAiSchema.safeParse({
    ...(typeof body === "object" && body !== null ? body : {}),
    projectId,
  });
  if (!parsed.success) {
    return generationFailure("That request was not valid.", 400);
  }
  const input = parsed.data;

  const terminal: { value: { message: string; status: number } | null } = { value: null };

  const response = await handleGeneration(projectId, async (id, userId) => {
    const db = getDb();
    const loaded = await findOwnedProjectWithPlan(id, userId);
    if (!loaded) {
      terminal.value = { message: "That project could not be found.", status: 404 };
      return null;
    }
    const profile = await findLaunchProfile(id, userId);

    const [manuscript] = await db
      .select({ id: manuscripts.id })
      .from(manuscripts)
      .where(and(eq(manuscripts.projectId, id), eq(manuscripts.userId, userId)))
      .limit(1);
    let authorBio: string | null = null;
    if (manuscript) {
      const [bio] = await db
        .select({ content: backMatterItems.content })
        .from(backMatterItems)
        .where(
          and(
            eq(backMatterItems.manuscriptId, manuscript.id),
            eq(backMatterItems.userId, userId),
            eq(backMatterItems.itemType, "author-bio"),
            eq(backMatterItems.isEnabled, true),
          ),
        )
        .limit(1);
      authorBio = bio ? richTextToPlainText(bio.content) : null;
    }

    const book: LaunchBookContext = {
      bookTitle: loaded.project.selectedTitle ?? loaded.project.title,
      subtitle: loaded.project.selectedSubtitle,
      bookPromise: loaded.plan?.coreBookPromise ?? null,
      readerDescription: loaded.plan?.readerOccupation ?? null,
      authorBio,
      launchGoal: profile?.primaryGoal ?? null,
      launchDateLabel: profile?.targetLaunchDate
        ? profile.targetLaunchDate.toISOString().slice(0, 10)
        : null,
      salesUrlPresent: Boolean(profile?.primarySalesUrl),
    };

    switch (input.tool) {
      case "strategy": {
        const { system, user } = buildLaunchStrategyPrompt({
          ...book,
          availableTimePerWeek: input.instruction ?? null,
          audienceSizeEstimate:
            profile?.audienceSizeEstimate != null ? String(profile.audienceSizeEstimate) : null,
          channelsConsidered: profile?.selectedChannels.join(", ") || null,
        });
        const outcome = await runStructuredGeneration({
          userId,
          projectId: id,
          kind: "launch-strategy",
          promptVersion: LAUNCH_PROMPT_VERSIONS["launch-strategy"],
          system,
          user,
          schema: launchStrategySchema,
          // Recommendations never overwrite the saved strategy.
          persist: async (output) => output,
        });
        return { tool: input.tool, output: outcome.output };
      }

      case "email-campaign": {
        if (!input.campaignId) {
          terminal.value = {
            message: "Email generation requires the campaign to draft into.",
            status: 400,
          };
          return null;
        }
        const [campaign] = await db
          .select()
          .from(emailCampaigns)
          .where(
            and(
              eq(emailCampaigns.id, input.campaignId),
              eq(emailCampaigns.userId, userId),
              eq(emailCampaigns.projectId, id),
            ),
          )
          .limit(1);
        if (!campaign) {
          terminal.value = { message: "That campaign could not be found.", status: 404 };
          return null;
        }
        const { system, user } = buildEmailCampaignPrompt({
          ...book,
          audience: campaign.audienceSegment,
          messageCount: 7,
        });
        const outcome = await runStructuredGeneration({
          userId,
          projectId: id,
          kind: "launch-email-campaign",
          targetId: campaign.id,
          promptVersion: LAUNCH_PROMPT_VERSIONS["launch-email-campaign"],
          system,
          user,
          schema: emailCampaignOutputSchema,
          // Drafts land as new *draft* versions the author must approve.
          persist: async (output, generationId) => {
            let saved = 0;
            await db.transaction(async (tx) => {
              for (const message of output.messages) {
                const messageKey = `ai-${message.sequence_number}`;
                const existingKey = await tx
                  .select({
                    versionNumber: emailMessages.versionNumber,
                    messageKey: emailMessages.messageKey,
                  })
                  .from(emailMessages)
                  .where(
                    and(
                      eq(emailMessages.emailCampaignId, campaign.id),
                      eq(emailMessages.userId, userId),
                      eq(emailMessages.sequenceNumber, message.sequence_number),
                      eq(emailMessages.isCurrent, 1),
                    ),
                  )
                  .orderBy(desc(emailMessages.versionNumber))
                  .limit(1);
                const key = existingKey[0]?.messageKey ?? messageKey;
                const latestVersion = existingKey[0]?.versionNumber ?? 0;
                await tx
                  .update(emailMessages)
                  .set({ isCurrent: 0, status: "superseded" })
                  .where(
                    and(
                      eq(emailMessages.emailCampaignId, campaign.id),
                      eq(emailMessages.userId, userId),
                      eq(emailMessages.messageKey, key),
                      eq(emailMessages.isCurrent, 1),
                    ),
                  );
                const bodyHtml = sanitizeRichText(
                  message.body
                    .split(/\n{2,}/)
                    .map((part) => `<p>${part.trim()}</p>`)
                    .join(""),
                  20_000,
                );
                await tx.insert(emailMessages).values({
                  emailCampaignId: campaign.id,
                  projectId: id,
                  userId,
                  sequenceNumber: message.sequence_number,
                  messageKey: key,
                  purpose: message.purpose,
                  subjectLine: message.subject_line_options[0] ?? null,
                  previewText: message.preview_text,
                  bodyHtml,
                  bodyPlainText: richTextToPlainText(bodyHtml),
                  callToActionText: message.call_to_action,
                  versionNumber: latestVersion + 1,
                  status: "draft",
                  createdBy: "ai",
                  generationId,
                  isCurrent: 1,
                });
                saved += 1;
              }
            });
            return { saved };
          },
        });
        return { tool: input.tool, ...outcome.persisted, output: outcome.output };
      }

      case "email-message":
      case "email-revision": {
        const revising = input.tool === "email-revision";
        let campaignId = input.campaignId ?? null;
        let messageKey = input.messageKey ?? null;
        let sequenceNumber = 1;
        let currentDraft: string | undefined;

        if (revising) {
          if (!input.messageId) {
            terminal.value = {
              message: "A revision requires the message you are revising.",
              status: 400,
            };
            return null;
          }
          const [message] = await db
            .select()
            .from(emailMessages)
            .where(
              and(
                eq(emailMessages.id, input.messageId),
                eq(emailMessages.userId, userId),
                eq(emailMessages.projectId, id),
              ),
            )
            .limit(1);
          if (!message) {
            terminal.value = { message: "That message could not be found.", status: 404 };
            return null;
          }
          campaignId = message.emailCampaignId;
          messageKey = message.messageKey;
          sequenceNumber = message.sequenceNumber;
          currentDraft = message.bodyPlainText;
        }
        if (!campaignId || !messageKey) {
          terminal.value = {
            message: "Email drafting requires the campaign and message.",
            status: 400,
          };
          return null;
        }
        const [campaign] = await db
          .select()
          .from(emailCampaigns)
          .where(
            and(
              eq(emailCampaigns.id, campaignId),
              eq(emailCampaigns.userId, userId),
              eq(emailCampaigns.projectId, id),
            ),
          )
          .limit(1);
        if (!campaign) {
          terminal.value = { message: "That campaign could not be found.", status: 404 };
          return null;
        }

        const kind = revising
          ? ("launch-email-revision" as const)
          : ("launch-email-message" as const);
        const { system, user } = buildEmailMessagePrompt({
          ...book,
          purpose: input.purpose ?? "A launch email",
          audience: campaign.audienceSegment,
          currentDraft,
          revisionInstruction: input.instruction,
        });
        const finalKey = messageKey;
        const outcome = await runStructuredGeneration({
          userId,
          projectId: id,
          kind,
          targetId: `${campaign.id}:${finalKey}`,
          promptVersion: LAUNCH_PROMPT_VERSIONS[kind],
          system,
          user,
          schema: emailMessageOutputSchema,
          persist: async (output, generationId) => {
            const bodyHtml = sanitizeRichText(
              output.body
                .split(/\n{2,}/)
                .map((part) => `<p>${part.trim()}</p>`)
                .join(""),
              20_000,
            );
            const row = await db.transaction(async (tx) => {
              const [latest] = await tx
                .select({ versionNumber: emailMessages.versionNumber })
                .from(emailMessages)
                .where(
                  and(
                    eq(emailMessages.emailCampaignId, campaign.id),
                    eq(emailMessages.userId, userId),
                    eq(emailMessages.messageKey, finalKey),
                  ),
                )
                .orderBy(desc(emailMessages.versionNumber))
                .limit(1)
                .for("update");
              await tx
                .update(emailMessages)
                .set({ isCurrent: 0, status: "superseded" })
                .where(
                  and(
                    eq(emailMessages.emailCampaignId, campaign.id),
                    eq(emailMessages.userId, userId),
                    eq(emailMessages.messageKey, finalKey),
                    eq(emailMessages.isCurrent, 1),
                  ),
                );
              const [inserted] = await tx
                .insert(emailMessages)
                .values({
                  emailCampaignId: campaign.id,
                  projectId: id,
                  userId,
                  sequenceNumber,
                  messageKey: finalKey,
                  purpose: output.purpose,
                  subjectLine: output.subject_line_options[0] ?? null,
                  previewText: output.preview_text,
                  bodyHtml,
                  bodyPlainText: richTextToPlainText(bodyHtml),
                  callToActionText: output.call_to_action,
                  versionNumber: (latest?.versionNumber ?? 0) + 1,
                  status: "draft",
                  createdBy: "ai",
                  generationId,
                  isCurrent: 1,
                })
                .returning({
                  id: emailMessages.id,
                  versionNumber: emailMessages.versionNumber,
                });
              return inserted;
            });
            return { messageId: row.id, versionNumber: row.versionNumber };
          },
        });
        return { tool: input.tool, ...outcome.persisted, output: outcome.output };
      }

      case "subject-lines": {
        const { system, user } = buildSubjectLinesPrompt({
          ...book,
          messagePurpose: input.purpose ?? "A launch email",
          bodyExcerpt: null,
        });
        const outcome = await runStructuredGeneration({
          userId,
          projectId: id,
          kind: "launch-subject-lines",
          promptVersion: LAUNCH_PROMPT_VERSIONS["launch-subject-lines"],
          system,
          user,
          schema: subjectLinesSchema,
          persist: async (output) => output,
        });
        // Deterministic guidance on top of the model's own warnings.
        const checkedOptions = outcome.output.options.map((option) => ({
          ...option,
          flags: checkSubjectLine(option.subject_line),
        }));
        return {
          tool: input.tool,
          output: { ...outcome.output, options: checkedOptions },
        };
      }

      case "social-campaign": {
        if (!input.campaignId) {
          terminal.value = {
            message: "Social generation requires the campaign to draft into.",
            status: 400,
          };
          return null;
        }
        const [campaign] = await db
          .select()
          .from(socialCampaigns)
          .where(
            and(
              eq(socialCampaigns.id, input.campaignId),
              eq(socialCampaigns.userId, userId),
              eq(socialCampaigns.projectId, id),
            ),
          )
          .limit(1);
        if (!campaign) {
          terminal.value = { message: "That campaign could not be found.", status: 404 };
          return null;
        }
        const platforms = campaign.selectedPlatforms.length
          ? campaign.selectedPlatforms
          : ["instagram"];
        const { system, user } = buildSocialCampaignPrompt({
          ...book,
          campaignType: campaign.campaignType,
          platforms,
          postCount: Math.min(platforms.length * 3, 12),
        });
        const outcome = await runStructuredGeneration({
          userId,
          projectId: id,
          kind: "launch-social-campaign",
          targetId: campaign.id,
          promptVersion: LAUNCH_PROMPT_VERSIONS["launch-social-campaign"],
          system,
          user,
          schema: socialCampaignOutputSchema,
          persist: async (output, generationId) => {
            let saved = 0;
            await db.transaction(async (tx) => {
              for (const post of output.posts) {
                if (!platforms.includes(post.platform)) continue;
                const [latest] = await tx
                  .select({ versionNumber: socialPosts.versionNumber })
                  .from(socialPosts)
                  .where(
                    and(
                      eq(socialPosts.socialCampaignId, campaign.id),
                      eq(socialPosts.userId, userId),
                      eq(socialPosts.postKey, post.post_key),
                      eq(socialPosts.platform, post.platform),
                    ),
                  )
                  .orderBy(desc(socialPosts.versionNumber))
                  .limit(1);
                await tx
                  .update(socialPosts)
                  .set({ isCurrent: 0, status: "superseded" })
                  .where(
                    and(
                      eq(socialPosts.socialCampaignId, campaign.id),
                      eq(socialPosts.userId, userId),
                      eq(socialPosts.postKey, post.post_key),
                      eq(socialPosts.platform, post.platform),
                      eq(socialPosts.isCurrent, 1),
                    ),
                  );
                await tx.insert(socialPosts).values({
                  socialCampaignId: campaign.id,
                  projectId: id,
                  userId,
                  postKey: post.post_key,
                  platform: post.platform,
                  contentType: post.content_type,
                  caption: richTextToPlainText(sanitizeRichText(post.caption, 6000)),
                  headline: post.headline || null,
                  callToAction: post.call_to_action,
                  hashtags: post.hashtag_suggestions,
                  visualDirection: post.visual_direction || null,
                  versionNumber: (latest?.versionNumber ?? 0) + 1,
                  status: "draft",
                  createdBy: "ai",
                  generationId,
                  isCurrent: 1,
                });
                saved += 1;
              }
            });
            return { saved };
          },
        });
        return { tool: input.tool, ...outcome.persisted, output: outcome.output };
      }

      case "social-post":
      case "platform-adaptation": {
        const adapting = input.tool === "platform-adaptation";
        let campaignId = input.campaignId ?? null;
        let currentCaption: string | undefined;
        let postKey = input.messageKey ?? `custom-${Date.now()}`;
        let contentType = input.contentType ?? "custom";
        if (adapting) {
          if (!input.postId || !input.platform) {
            terminal.value = {
              message: "Adaptation requires the post and the target platform.",
              status: 400,
            };
            return null;
          }
          const [post] = await db
            .select()
            .from(socialPosts)
            .where(
              and(
                eq(socialPosts.id, input.postId),
                eq(socialPosts.userId, userId),
                eq(socialPosts.projectId, id),
              ),
            )
            .limit(1);
          if (!post) {
            terminal.value = { message: "That post could not be found.", status: 404 };
            return null;
          }
          campaignId = post.socialCampaignId;
          currentCaption = post.caption;
          postKey = post.postKey;
          contentType = post.contentType;
        }
        if (!campaignId || !input.platform) {
          terminal.value = {
            message: "Post drafting requires the campaign and platform.",
            status: 400,
          };
          return null;
        }
        const [campaign] = await db
          .select()
          .from(socialCampaigns)
          .where(
            and(
              eq(socialCampaigns.id, campaignId),
              eq(socialCampaigns.userId, userId),
              eq(socialCampaigns.projectId, id),
            ),
          )
          .limit(1);
        if (!campaign) {
          terminal.value = { message: "That campaign could not be found.", status: 404 };
          return null;
        }
        const kind = adapting
          ? ("launch-platform-adaptation" as const)
          : ("launch-social-post" as const);
        const { system, user } = buildSocialPostPrompt({
          ...book,
          contentType,
          platform: input.platform,
          currentCaption,
          instruction: input.instruction,
        });
        const targetPlatform = input.platform;
        const finalPostKey = postKey;
        const finalContentType = contentType;
        const outcome = await runStructuredGeneration({
          userId,
          projectId: id,
          kind,
          targetId: `${campaign.id}:${finalPostKey}:${targetPlatform}`,
          promptVersion: LAUNCH_PROMPT_VERSIONS[kind],
          system,
          user,
          schema: socialPostOutputSchema,
          persist: async (output, generationId) => {
            const row = await db.transaction(async (tx) => {
              const [latest] = await tx
                .select({ versionNumber: socialPosts.versionNumber })
                .from(socialPosts)
                .where(
                  and(
                    eq(socialPosts.socialCampaignId, campaign.id),
                    eq(socialPosts.userId, userId),
                    eq(socialPosts.postKey, finalPostKey),
                    eq(socialPosts.platform, targetPlatform),
                  ),
                )
                .orderBy(desc(socialPosts.versionNumber))
                .limit(1)
                .for("update");
              await tx
                .update(socialPosts)
                .set({ isCurrent: 0, status: "superseded" })
                .where(
                  and(
                    eq(socialPosts.socialCampaignId, campaign.id),
                    eq(socialPosts.userId, userId),
                    eq(socialPosts.postKey, finalPostKey),
                    eq(socialPosts.platform, targetPlatform),
                    eq(socialPosts.isCurrent, 1),
                  ),
                );
              const [inserted] = await tx
                .insert(socialPosts)
                .values({
                  socialCampaignId: campaign.id,
                  projectId: id,
                  userId,
                  postKey: finalPostKey,
                  platform: targetPlatform,
                  contentType: finalContentType,
                  caption: richTextToPlainText(sanitizeRichText(output.caption, 6000)),
                  headline: output.headline || null,
                  callToAction: output.call_to_action,
                  hashtags: output.hashtag_suggestions,
                  visualDirection: output.visual_direction || null,
                  versionNumber: (latest?.versionNumber ?? 0) + 1,
                  status: "draft",
                  createdBy: "ai",
                  generationId,
                  isCurrent: 1,
                })
                .returning({ id: socialPosts.id, versionNumber: socialPosts.versionNumber });
              return inserted;
            });
            return { postId: row.id, versionNumber: row.versionNumber };
          },
        });
        return { tool: input.tool, ...outcome.persisted, output: outcome.output };
      }

      case "cover-reveal": {
        const { system, user } = buildCoverRevealPrompt({
          ...book,
          platforms: input.platforms ?? ["instagram", "linkedin"],
          revealDateLabel: null,
        });
        const outcome = await runStructuredGeneration({
          userId,
          projectId: id,
          kind: "launch-cover-reveal",
          promptVersion: LAUNCH_PROMPT_VERSIONS["launch-cover-reveal"],
          system,
          user,
          schema: coverRevealOutputSchema,
          persist: async (output) => output,
        });
        return { tool: input.tool, output: outcome.output };
      }

      case "outreach": {
        if (!profile) {
          terminal.value = {
            message: "Start launch planning before drafting outreach.",
            status: 400,
          };
          return null;
        }
        // No contact identity enters the prompt — type and relationship only.
        const { system, user } = buildOutreachPrompt({
          ...book,
          messageType: input.messageType ?? "launch_team_invite",
          contactType: input.contactType ?? null,
          relationshipContext: input.relationshipContext ?? null,
        });
        const messageType = input.messageType ?? "launch_team_invite";
        const outcome = await runStructuredGeneration({
          userId,
          projectId: id,
          kind: "launch-outreach",
          targetId: messageType,
          promptVersion: LAUNCH_PROMPT_VERSIONS["launch-outreach"],
          system,
          user,
          schema: outreachOutputSchema,
          persist: async (output, generationId) => {
            const row = await db.transaction(async (tx) => {
              const [latest] = await tx
                .select({
                  versionNumber: outreachMessages.versionNumber,
                  id: outreachMessages.id,
                })
                .from(outreachMessages)
                .where(
                  and(
                    eq(outreachMessages.launchProfileId, profile.id),
                    eq(outreachMessages.userId, userId),
                    eq(outreachMessages.messageType, messageType),
                  ),
                )
                .orderBy(desc(outreachMessages.versionNumber))
                .limit(1)
                .for("update");
              if (latest) {
                await tx
                  .update(outreachMessages)
                  .set({ isCurrent: 0, status: "superseded" })
                  .where(eq(outreachMessages.id, latest.id));
              }
              const [inserted] = await tx
                .insert(outreachMessages)
                .values({
                  launchProfileId: profile.id,
                  projectId: id,
                  userId,
                  messageType,
                  subject: output.subject,
                  body: richTextToPlainText(sanitizeRichText(output.body, 20_000)),
                  versionNumber: (latest?.versionNumber ?? 0) + 1,
                  status: "draft",
                  createdBy: "ai",
                  generationId,
                  isCurrent: 1,
                })
                .returning({
                  id: outreachMessages.id,
                  versionNumber: outreachMessages.versionNumber,
                });
              return inserted;
            });
            return { outreachMessageId: row.id, versionNumber: row.versionNumber };
          },
        });
        return { tool: input.tool, ...outcome.persisted, output: outcome.output };
      }

      case "review-request": {
        const { system, user } = buildReviewRequestPrompt({
          ...book,
          audience: input.audience ?? null,
          timing: input.timing ?? null,
        });
        const outcome = await runStructuredGeneration({
          userId,
          projectId: id,
          kind: "launch-review-request",
          promptVersion: LAUNCH_PROMPT_VERSIONS["launch-review-request"],
          system,
          user,
          schema: reviewRequestOutputSchema,
          persist: async (output) => output,
        });
        // Deterministic policy check runs even on AI output.
        const flags = [
          ...checkReviewRequestText(outcome.output.request_text),
          ...checkReviewRequestText(outcome.output.follow_up_text),
        ];
        return {
          tool: input.tool,
          output: {
            ...outcome.output,
            risk_flags: [...outcome.output.risk_flags, ...flags.map((flag) => flag.message)],
          },
        };
      }

      case "retrospective": {
        const [retro] = await db
          .select()
          .from(launchRetrospectives)
          .where(
            and(
              eq(launchRetrospectives.projectId, id),
              eq(launchRetrospectives.userId, userId),
            ),
          )
          .limit(1);
        if (!retro) {
          terminal.value = {
            message: "Record your retrospective notes before asking for a summary.",
            status: 400,
          };
          return null;
        }
        const metrics = await db
          .select()
          .from(launchMetrics)
          .where(and(eq(launchMetrics.projectId, id), eq(launchMetrics.userId, userId)))
          .orderBy(desc(launchMetrics.metricDate))
          .limit(50);
        const metricsSummary = metrics.length
          ? metrics
              .map(
                (metric) =>
                  `${metric.metricDate.toISOString().slice(0, 10)} ${metric.metricType}: ${metric.metricValue} ${metric.metricUnit} (manual entry)`,
              )
              .join("\n")
          : null;
        const authorNotes = [
          ["Wins", retro.wins],
          ["Challenges", retro.challenges],
          ["Lessons", retro.lessons],
          ["Best channel", retro.bestChannel],
          ["Best content", retro.bestContent],
          ["Audience feedback", retro.audienceFeedback],
          ["Repeat", retro.whatToRepeat],
          ["Change", retro.whatToChange],
          ["Next 30 days", retro.next30Days],
          ["Next 90 days", retro.next90Days],
        ]
          .filter(([, value]) => value)
          .map(([label, value]) => `${label}: ${value}`)
          .join("\n");
        if (!authorNotes) {
          terminal.value = {
            message: "Record your retrospective notes before asking for a summary.",
            status: 400,
          };
          return null;
        }
        const { system, user } = buildRetrospectivePrompt({
          bookTitle: book.bookTitle,
          goalSummary: retro.goalSummary,
          authorNotes,
          recordedMetricsSummary: metricsSummary,
        });
        const outcome = await runStructuredGeneration({
          userId,
          projectId: id,
          kind: "launch-retrospective",
          promptVersion: LAUNCH_PROMPT_VERSIONS["launch-retrospective"],
          system,
          user,
          schema: retrospectiveOutputSchema,
          persist: async (output) => output,
        });
        return { tool: input.tool, output: outcome.output };
      }
    }
  });

  return terminal.value
    ? generationFailure(terminal.value.message, terminal.value.status)
    : response;
}
