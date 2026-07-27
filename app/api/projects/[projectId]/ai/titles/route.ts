import { generateTitlesForProject } from "@/lib/ai/features";
import { handleGeneration } from "../shared";

/** Generate ten title options for an owned project. */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  return handleGeneration(projectId, async (id, userId) => {
    const { options } = await generateTitlesForProject(id, userId);
    return { count: options.length };
  });
}
