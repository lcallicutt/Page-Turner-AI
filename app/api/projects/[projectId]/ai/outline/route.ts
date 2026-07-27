import { generateOutlineForProject } from "@/lib/ai/features";
import { handleGeneration } from "../shared";

/** Generate a full outline (a new version) for an owned project. */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  return handleGeneration(projectId, async (id, userId) => {
    const { version } = await generateOutlineForProject(id, userId);
    return { version };
  });
}
