import { cookies } from "next/headers";
import { apiError, isJsonObject, NO_STORE_HEADERS, readJson } from "@/lib/api-response";
import { getCurrentSession, jobatariumOrganizations, ORGANIZATION_COOKIE } from "@/lib/perminister";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readJson(request, 8 * 1024);
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Invalid request.");
  }
  if (!isJsonObject(body) || typeof body.organizationId !== "string") {
    return apiError("Choose an organization.");
  }
  const session = await getCurrentSession();
  if (!session) return apiError("Sign in to continue.", 401);
  const requestedOrganizationId = body.organizationId.toLowerCase();
  const organization = jobatariumOrganizations(session).find(
    (item) => item.organizationId.toLowerCase() === requestedOrganizationId,
  );
  if (!organization)
    return apiError("You do not have Jobatarium access to that organization.", 403);
  (await cookies()).set(ORGANIZATION_COOKIE, organization.organizationId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return Response.json({ selected: organization }, { headers: NO_STORE_HEADERS });
}
