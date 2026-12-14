import "server-only";

import { cookies } from "next/headers";
import { z } from "zod";
import { apiError } from "@/lib/api-response";
import { authorizeRequest } from "@/lib/perminister";
import { ORGANIZATION_COOKIE } from "./perminister";

const organizationIdSchema = z.string().uuid();

export async function resolveOrganizationId(request: Request, body?: unknown) {
  const url = new URL(request.url);
  const candidate =
    url.searchParams.get("organizationId") ??
    (typeof body === "object" &&
    body !== null &&
    typeof (body as Record<string, unknown>).organizationId === "string"
      ? String((body as Record<string, unknown>).organizationId)
      : undefined) ??
    (await cookies()).get(ORGANIZATION_COOKIE)?.value;
  const parsed = organizationIdSchema.safeParse(candidate);
  return parsed.success ? parsed.data.toLowerCase() : null;
}

export function isResponse(value: unknown): value is Response {
  return value instanceof Response;
}

export async function authorizeOrganizationRequest(request: Request, action: string) {
  const organizationId = await resolveOrganizationId(request);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const actor = await authorizeRequest(request, organizationId, action);
  if (isResponse(actor)) return actor;
  return { organizationId, actor };
}
