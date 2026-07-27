import { generatePositioningForProject } from "@/lib/ai/features";
import { handleGeneration } from "../shared";

/** Generate a positioning recommendation for an owned project. */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  return handleGeneration(projectId, async (id, userId) => {
    const { recommendation } = await generatePositioningForProject(id, userId);
    return { recommendationId: recommendation.id };
  });
}
