import { ACTIONS } from "@/lib/actions";
import { apiError, isJsonObject } from "@/lib/api-response";
import { authorizeRequest, consumerRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const integrationName = "screens-transcriber-discovery";
const maxFormBytes = 8 * 1024;

function download(contents: string) {
  return new Response(contents, {
    headers: {
      "Cache-Control": "no-store, private",
      "Content-Disposition": 'attachment; filename=".env.jobatarium-producer"',
      "Content-Type": "text/plain; charset=utf-8",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return apiError("Submit this request from the Jobatarium dashboard.", 403);
  }
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/x-www-form-urlencoded")) {
    return apiError("Submit this request using the producer key form.", 415);
  }

  let form: URLSearchParams;
  try {
    const body = await request.text();
    if (Buffer.byteLength(body, "utf8") > maxFormBytes) {
      return apiError("Request body is too large.", 413);
    }
    form = new URLSearchParams(body);
  } catch {
    return apiError("Request body must be a valid form.");
  }
  const organizationId = await resolveOrganizationId(request, {
    organizationId: form.get("organizationId") ?? undefined,
  });
  if (!organizationId) return apiError("Provide a valid organizationId.");

  const actor = await authorizeRequest(request, organizationId, ACTIONS.workersManage);
  if (isResponse(actor)) return actor;
  if (actor.source !== "session") {
    return apiError("Sign in with an organization admin account to create producer keys.", 403);
  }

  let servicePrincipalId: string | null = null;
  try {
    const integrationValue = await consumerRequest(
      actor.token,
      "/api/auth/consumer/integrations",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId, name: integrationName }),
      },
    );
    if (
      !isJsonObject(integrationValue) ||
      !isJsonObject(integrationValue.integration) ||
      typeof integrationValue.integration.servicePrincipalId !== "string"
    ) {
      return apiError("Perminister returned an invalid integration record.", 502);
    }
    servicePrincipalId = integrationValue.integration.servicePrincipalId;

    const keyValue = await consumerRequest(
      actor.token,
      `/api/auth/consumer/integrations/${encodeURIComponent(servicePrincipalId)}/keys`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId,
          scopeKind: "product",
          actions: [ACTIONS.jobsSubmit],
        }),
      },
    );
    if (
      !isJsonObject(keyValue) ||
      !isJsonObject(keyValue.key) ||
      typeof keyValue.token !== "string" ||
      keyValue.token.length < 20 ||
      keyValue.token.length > 4096 ||
      /\s/.test(keyValue.token)
    ) {
      throw new Error("Perminister did not return a valid producer API key.");
    }

    const apiUrl = new URL(request.url).origin;
    const contents = [
      "# Keep this file private. It contains a Jobatarium producer credential.",
      `JOBATARIUM_API_URL=${apiUrl}`,
      `JOBATARIUM_ORGANIZATION_ID=${organizationId}`,
      `JOBATARIUM_PRODUCER_TOKEN=${keyValue.token}`,
      "",
    ].join("\n");
    return download(contents);
  } catch (error) {
    if (servicePrincipalId) {
      try {
        await consumerRequest(
          actor.token,
          `/api/auth/consumer/integrations/${encodeURIComponent(servicePrincipalId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "disabled" }),
          },
        );
      } catch {
        // The error response remains generic; a failed cleanup must not leak key material.
      }
    }
    return apiError(error instanceof Error ? error.message : "Could not create producer key.", 502);
  }
}
