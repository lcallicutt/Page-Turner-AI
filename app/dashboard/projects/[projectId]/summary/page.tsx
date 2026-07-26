import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProjectWithPlan } from "@/lib/db/projects";
import { calculatePlanningProgress, canCompletePlanning } from "@/lib/planning/progress";
import { compareChapterWordsToTarget } from "@/lib/planning/writing-plan";
import { BOOK_TYPES } from "@/lib/validations/project";
import { READER_EXPERIENCE_LEVELS, WRITING_TIMES } from "@/lib/validations/planning";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { CompletePlanningButton } from "@/components/planning/complete-planning-button";

export const metadata: Metadata = {
  title: "Book Plan Summary",
};

function labelFor(options: readonly { value: string; label: string }[], value?: string | null) {
  return options.find((option) => option.value === value)?.label ?? null;
}

/** One labelled answer, with a graceful placeholder when it is still blank. */
function Answer({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className={value ? "whitespace-pre-wrap" : "text-muted-foreground italic"}>
        {value || "Not answered yet"}
      </dd>
    </div>
  );
}

function ListAnswer({ label, values }: { label: string; values?: string[] | null }) {
  const items = (values ?? []).filter((item) => item.trim().length > 0);
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd>
        {items.length > 0 ? (
          <ul className="list-inside list-disc">
            {items.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        ) : (
          <span className="text-muted-foreground italic">Not answered yet</span>
        )}
      </dd>
    </div>
  );
}

function SectionCard({
  title,
  editHref,
  editLabel,
  children,
}: {
  title: string;
  editHref: string;
  editLabel: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <CardTitle asChild>
            <h2 className="text-lg">{title}</h2>
          </CardTitle>
          <Button variant="ghost" size="sm" asChild>
            <Link href={editHref}>
              <Pencil className="size-4" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Edit</span>
              <span className="sr-only">{editLabel}</span>
            </Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <dl className="flex flex-col gap-4">{children}</dl>
      </CardContent>
    </Card>
  );
}

export default async function SummaryPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  await requireAuth();
  const { projectId } = await params;

  const userId = await getCurrentUserId();
  if (!userId) notFound();

  const loaded = await findOwnedProjectWithPlan(projectId, userId);
  if (!loaded) notFound();

  const { project, plan, chapters } = loaded;
  const planningProgress = calculatePlanningProgress(plan, chapters);
  const canComplete = canCompletePlanning(plan, chapters);
  const wordComparison = compareChapterWordsToTarget(plan?.targetWordCount, chapters);
  const planHref = `/dashboard/projects/${projectId}/plan`;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight">{project.title}</h1>
          <Badge variant="secondary">
            {labelFor(BOOK_TYPES, project.bookType) ?? project.bookType}
          </Badge>
          {plan?.planningCompletedAt && <Badge>Planning complete</Badge>}
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground text-sm">
            {planningProgress}% of your book plan is complete
          </p>
          <Progress
            value={planningProgress}
            aria-label={`Planning progress: ${planningProgress} percent complete`}
          />
        </div>
      </div>

      <SectionCard
        title="Book Vision"
        editHref={`${planHref}?step=book-vision`}
        editLabel="Edit Book Vision"
      >
        <Answer label="Why you're writing this book" value={plan?.whyWriting} />
        <Answer label="Reader transformation" value={plan?.readerTransformation} />
        <Answer label="Main problem solved" value={plan?.primaryProblem} />
        <Answer label="What readers can do afterwards" value={plan?.desiredReaderAction} />
        <Answer label="Your connection to the topic" value={plan?.personalConnection} />
      </SectionCard>

      <SectionCard
        title="Reader Avatar"
        editHref={`${planHref}?step=reader-avatar`}
        editLabel="Edit Reader Avatar"
      >
        <Answer label="Age range" value={plan?.readerAgeRange} />
        <Answer label="Occupation or life stage" value={plan?.readerOccupation} />
        <Answer
          label="Experience level"
          value={labelFor(READER_EXPERIENCE_LEVELS, plan?.readerExperienceLevel)}
        />
        <Answer label="Biggest challenge" value={plan?.readerBiggestChallenge} />
        <Answer label="Desired outcome" value={plan?.readerDesiredOutcome} />
        <ListAnswer label="Common objections" values={plan?.readerCommonObjections} />
        <ListAnswer label="Fears or concerns" values={plan?.readerFears} />
        <ListAnswer label="Motivations" values={plan?.readerMotivations} />
      </SectionCard>

      <SectionCard
        title="Book Positioning"
        editHref={`${planHref}?step=positioning`}
        editLabel="Edit Book Positioning"
      >
        <Answer label="Unique angle" value={plan?.uniqueAngle} />
        <Answer label="Existing resources on this topic" value={plan?.competingBooks} />
        <Answer label="What makes your book different" value={plan?.bookDifference} />
        <Answer label="Core promise" value={plan?.coreBookPromise} />
        <Answer label="Why readers can trust you" value={plan?.credibilityReason} />
      </SectionCard>

      <SectionCard
        title="Writing Plan"
        editHref={`${planHref}?step=writing-plan`}
        editLabel="Edit Writing Plan"
      >
        <Answer
          label="Target word count"
          value={
            plan?.targetWordCount ? `${plan.targetWordCount.toLocaleString()} words` : null
          }
        />
        <Answer
          label="Daily word goal"
          value={plan?.dailyWordGoal ? `${plan.dailyWordGoal.toLocaleString()} words` : null}
        />
        <Answer
          label="Writing days per week"
          value={plan?.weeklyWritingDays ? String(plan.weeklyWritingDays) : null}
        />
        <Answer label="Planned start" value={plan?.plannedStartDate} />
        <Answer label="Target completion" value={plan?.targetCompletionDate} />
        <Answer
          label="Preferred writing time"
          value={labelFor(WRITING_TIMES, plan?.preferredWritingTime)}
        />
      </SectionCard>

      <SectionCard
        title="Chapter Plan"
        editHref={`${planHref}?step=chapter-plan`}
        editLabel="Edit Chapter Plan"
      >
        <div className="flex flex-col gap-1">
          <dt className="text-muted-foreground text-sm">Chapters</dt>
          <dd>
            {chapters.length > 0 ? (
              <ol className="flex list-inside list-decimal flex-col gap-2">
                {chapters.map((chapter) => (
                  <li key={chapter.id}>
                    <span className="font-medium">
                      {chapter.workingTitle || "Untitled chapter"}
                    </span>
                    {chapter.mainTopic && (
                      <span className="text-muted-foreground"> — {chapter.mainTopic}</span>
                    )}
                    {chapter.estimatedWordCount ? (
                      <span className="text-muted-foreground">
                        {" "}
                        ({chapter.estimatedWordCount.toLocaleString()} words)
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
            ) : (
              <span className="text-muted-foreground italic">No chapters planned yet</span>
            )}
          </dd>
        </div>
        <Answer
          label="Estimated chapter total"
          value={
            wordComparison.total > 0 ? `${wordComparison.total.toLocaleString()} words` : null
          }
        />
      </SectionCard>

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Finish your plan</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <CompletePlanningButton
            projectId={projectId}
            canComplete={canComplete}
            isComplete={Boolean(plan?.planningCompletedAt)}
          />
        </CardContent>
      </Card>
    </div>
  );
}
