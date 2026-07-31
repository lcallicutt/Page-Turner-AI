import { NextResponse, type NextRequest } from "next/server";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

/**
 * Everything a signed-in author can reach. Manuscript routes live under
 * /dashboard, but the Phase 4 generation endpoints are addressed by
 * chapter and section id rather than nested under a project, so they need
 * naming here explicitly — an endpoint that spends an author's AI
 * allowance must never be reachable without a session.
 *
 * The handlers re-derive the user from the session and re-check ownership
 * regardless; this matcher is the outer gate, not the only one.
 */
const isProtectedRoute = createRouteMatcher([
  "/dashboard(.*)",
  "/api/projects(.*)",
  "/api/chapters(.*)",
  "/api/sections(.*)",
  "/api/exports(.*)",
]);

/**
 * Hermetic end-to-end tests run without real Clerk credentials, so Clerk's
 * dev-instance handshake redirect would send the browser off-site. With
 * E2E_TESTING=1 we enforce the same route protection (unauthenticated
 * visitors never reach /dashboard) without contacting Clerk. This flag is
 * only read at server start and must never be set in production.
 */
function e2eMiddleware(req: NextRequest) {
  if (isProtectedRoute(req)) {
    // APIs answer 401 JSON; pages redirect to sign-in, matching production.
    if (req.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/sign-in", req.url));
  }
  return NextResponse.next();
}

const productionMiddleware = clerkMiddleware(async (auth, req) => {
  if (isProtectedRoute(req)) {
    await auth.protect();
  }
});

export default process.env.E2E_TESTING === "1" ? e2eMiddleware : productionMiddleware;

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
