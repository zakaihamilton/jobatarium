import "server-only";

import { cookies } from "next/headers";
import { z } from "zod";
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
