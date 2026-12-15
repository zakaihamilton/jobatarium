import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { apiError, isJsonObject, readJson } from "@/lib/api-response";
import { artifactDownloadUrl } from "@/lib/artifacts";
import { createJob, getProducerJobDetail } from "@/lib/jobs";
import { type AuthorizedActor, authorizeRequest } from "@/lib/perminister";
import { resolveOrganizationId } from "@/lib/route-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const protocolVersion = "2025-06-18";
const maxPayloadBytes = 700_000;

type RpcId = string | number;
type RpcRequest = {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
};

type RpcMessageResult = Record<string, unknown> | null;

const mcpHeaders = {
  "Cache-Control": "no-store",
  "MCP-Protocol-Version": protocolVersion,
};

function rpcResponse(id: RpcId, result: Record<string, unknown>) {
  return { jsonrpc: "2.0", id, result };
}

function rpcErrorObject(id: RpcId | null, code: number, message: string) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function rpcError(id: RpcId | null, code: number, message: string, status = 200) {
  return Response.json(rpcErrorObject(id, code, message), { status, headers: mcpHeaders });
}

const jobTool = {
  name: "submit_job",
  description:
    "Queue a job for an active Jobatarium worker. The handler must already be configured on a worker in this organization; payload contains only that handler's input.",
  inputSchema: {
    type: "object",
    properties: {
      handler: {
        type: "string",
        pattern: "^[a-z][a-z0-9_.-]{1,127}$",
        description: "The exact handler name configured on a connected worker.",
      },
      payload: {
        type: "object",
        description: "JSON input passed to the configured handler.",
      },
      targetWorkerId: {
        type: "string",
        format: "uuid",
        description: "Optional worker UUID to target. Omit to use any eligible worker.",
      },
      idempotencyKey: {
        type: "string",
        maxLength: 128,
        pattern: "^[A-Za-z0-9._:-]+$",
        description: "Optional key that prevents duplicate jobs when a submission is retried.",
      },
    },
    required: ["handler"],
    additionalProperties: false,
  },
};

const handlersTool = {
  name: "list_handlers",
  description: "List handlers advertised by currently connected workers in this organization.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
};

const getJobTool = {
  name: "get_job",
  description:
    "Get the status and result of a job submitted with this producer key, including output artifact metadata and short-lived download URLs.",
  inputSchema: {
    type: "object",
    properties: {
      jobId: { type: "string", format: "uuid", description: "The Jobatarium job ID." },
    },
    required: ["jobId"],
    additionalProperties: false,
  },
};

function isRpcId(value: unknown): value is RpcId {
  return typeof value === "string" || (typeof value === "number" && Number.isFinite(value));
}

function isValidIdempotencyKey(value: unknown): value is string {
  return typeof value === "string" && value.length <= 128 && /^[A-Za-z0-9._:-]+$/.test(value);
}

async function listHandlers(actor: AuthorizedActor) {
  const result = await (await getPool()).query<{
    name: string;
    capabilities: string[];
  }>(
    `SELECT name, capabilities
     FROM workers
     WHERE organization_id = $1 AND status = 'active'
       AND last_seen_at > now() - interval '5 minutes'
     ORDER BY name`,
    [actor.organizationId],
  );
  const handlers = result.rows.flatMap((worker) =>
    worker.capabilities.map((handler) => ({ worker: worker.name, handler })),
  );
  return {
    content: [
      {
        type: "text",
        text:
          handlers.length > 0
            ? JSON.stringify(handlers)
            : "No workers have reported available handlers in the last five minutes.",
      },
    ],
    structuredContent: { handlers },
  };
}

async function getJob(argumentsValue: unknown, actor: AuthorizedActor) {
  if (!isJsonObject(argumentsValue) || typeof argumentsValue.jobId !== "string") {
    return { kind: "invalid" as const, message: "get_job requires a jobId." };
  }
  if (!/^[0-9a-f-]{36}$/i.test(argumentsValue.jobId)) {
    return { kind: "invalid" as const, message: "jobId must be a UUID." };
  }

  try {
    const detail = await getProducerJobDetail(await getPool(), actor, argumentsValue.jobId);
    if (!detail) {
      return {
        kind: "result" as const,
        isError: true,
        content: [{ type: "text", text: "Job not found for this producer." }],
      };
    }
    const job = detail.job;
    const outputArtifacts = await Promise.all(
      detail.artifacts.map(async (artifact) => {
        let downloadUrl: string | null = null;
        if (artifact.state === "ready") {
          try {
            downloadUrl = await artifactDownloadUrl(artifact);
          } catch {
            // Keep job status available if signing a download URL temporarily fails.
          }
        }
        return {
          id: artifact.id,
          state: artifact.state,
          fileName: artifact.fileName,
          contentType: artifact.contentType,
          sizeBytes: artifact.sizeBytes,
          createdAt: artifact.createdAt,
          completedAt: artifact.completedAt,
          downloadUrl,
          ...(downloadUrl ? { downloadUrlExpiresInSeconds: 900 } : {}),
        };
      }),
    );
    const result = {
      id: job.id,
      handler: job.handler,
      state: job.state,
      result: job.result,
      errorMessage: job.errorMessage,
      progress: job.progress,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      updatedAt: job.updatedAt,
      finishedAt: job.finishedAt,
      outputArtifacts,
    };
    return {
      kind: "result" as const,
      content: [{ type: "text", text: JSON.stringify(result) }],
      structuredContent: { job: result },
    };
  } catch {
    return {
      kind: "result" as const,
      isError: true,
      content: [{ type: "text", text: "Could not read this job." }],
    };
  }
}

async function submitJob(argumentsValue: unknown, actor: AuthorizedActor) {
  if (!isJsonObject(argumentsValue)) {
    return { kind: "invalid" as const, message: "submit_job arguments must be an object." };
  }
  const args = argumentsValue;
  const handler = args.handler;
  const payload = args.payload ?? {};
  const targetWorkerId = args.targetWorkerId;
  const idempotencyKey = args.idempotencyKey;
  if (typeof handler !== "string" || !/^[a-z][a-z0-9_.-]{1,127}$/.test(handler)) {
    return { kind: "invalid" as const, message: "Provide a valid handler name." };
  }
  if (
    !isJsonObject(payload) ||
    Buffer.byteLength(JSON.stringify(payload), "utf8") > maxPayloadBytes
  ) {
    return { kind: "invalid" as const, message: "Payload must be a JSON object under 700 KB." };
  }
  if (
    targetWorkerId !== undefined &&
    (typeof targetWorkerId !== "string" || !/^[0-9a-f-]{36}$/i.test(targetWorkerId))
  ) {
    return { kind: "invalid" as const, message: "targetWorkerId must be a UUID." };
  }
  if (idempotencyKey !== undefined && !isValidIdempotencyKey(idempotencyKey)) {
    return {
      kind: "invalid" as const,
      message: "idempotencyKey must be up to 128 valid characters.",
    };
  }

  try {
    const job = await createJob(await getPool(), actor, {
      handler,
      payload,
      targetWorkerId: targetWorkerId ?? null,
      idempotencyKey,
    });
    const submitted = { id: job.id, handler: job.handler, state: job.state };
    return {
      kind: "result" as const,
      content: [{ type: "text", text: `Queued ${job.handler} as job ${job.id}.` }],
      structuredContent: { job: submitted },
    };
  } catch (error) {
    return {
      kind: "result" as const,
      isError: true,
      content: [
        {
          type: "text",
          text: error instanceof Error ? error.message : "Could not queue job.",
        },
      ],
    };
  }
}

async function handleRpcMessage(
  message: unknown,
  actor: AuthorizedActor,
): Promise<RpcMessageResult> {
  if (!isJsonObject(message)) return rpcErrorObject(null, -32600, "Invalid Request.");
  const rpc = message as RpcRequest;
  const id = isRpcId(rpc.id) ? rpc.id : null;
  if (
    rpc.jsonrpc === "2.0" &&
    id !== null &&
    typeof rpc.method !== "string" &&
    ("result" in rpc || "error" in rpc)
  ) {
    // The server does not initiate requests, so there is no response to correlate.
    return null;
  }
  if (rpc.jsonrpc !== "2.0" || typeof rpc.method !== "string") {
    return rpcErrorObject(id, -32600, "Invalid Request.");
  }

  // JSON-RPC notifications have no id and must never receive a response.
  if (rpc.id === undefined) return null;
  if (id === null) return rpcErrorObject(null, -32600, "Invalid Request.");
  if (rpc.method.startsWith("notifications/")) {
    return rpcErrorObject(id, -32600, "Notifications must not include an id.");
  }

  if (rpc.method === "initialize") {
    if (!isJsonObject(rpc.params) || typeof rpc.params.protocolVersion !== "string") {
      return rpcErrorObject(id, -32602, "Invalid initialize parameters.");
    }
    return rpcResponse(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "jobatarium", version: "0.1.0" },
      instructions:
        "Use list_handlers to find handlers, submit_job to queue work, and get_job to read status, results, and output artifacts for jobs submitted with this producer key.",
    });
  }
  if (rpc.method === "ping") return rpcResponse(id, {});
  if (rpc.method === "tools/list")
    return rpcResponse(id, { tools: [handlersTool, jobTool, getJobTool] });

  if (rpc.method === "tools/call") {
    if (!isJsonObject(rpc.params) || typeof rpc.params.name !== "string") {
      return rpcErrorObject(id, -32602, "Invalid tools/call parameters.");
    }
    const toolName = rpc.params.name;
    const args = rpc.params.arguments;
    if (toolName === "list_handlers") {
      if (args !== undefined && (!isJsonObject(args) || Object.keys(args).length > 0)) {
        return rpcErrorObject(id, -32602, "list_handlers does not accept arguments.");
      }
      try {
        return rpcResponse(id, await listHandlers(actor));
      } catch {
        return rpcResponse(id, {
          isError: true,
          content: [{ type: "text", text: "Could not list available handlers." }],
        });
      }
    }
    if (toolName === "submit_job") {
      if (!isJsonObject(args)) {
        return rpcErrorObject(id, -32602, "submit_job requires an arguments object.");
      }
      if (
        Object.keys(args).some(
          (key) => !["handler", "payload", "targetWorkerId", "idempotencyKey"].includes(key),
        )
      ) {
        return rpcErrorObject(id, -32602, "submit_job received an unsupported argument.");
      }
      const submitted = await submitJob(args, actor);
      if (submitted.kind === "invalid") return rpcErrorObject(id, -32602, submitted.message);
      const { kind: _kind, ...result } = submitted;
      return rpcResponse(id, result);
    }
    if (toolName === "get_job") {
      if (!isJsonObject(args)) {
        return rpcErrorObject(id, -32602, "get_job requires an arguments object.");
      }
      if (Object.keys(args).some((key) => key !== "jobId")) {
        return rpcErrorObject(id, -32602, "get_job received an unsupported argument.");
      }
      const detail = await getJob(args, actor);
      if (detail.kind === "invalid") return rpcErrorObject(id, -32602, detail.message);
      const { kind: _kind, ...result } = detail;
      return rpcResponse(id, result);
    }
    return rpcErrorObject(id, -32602, `Unknown tool: ${toolName}`);
  }

  return rpcErrorObject(id, -32601, `Method not found: ${rpc.method}`);
}

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return apiError("MCP requests must use application/json.", 415);
  }
  if (
    request.headers.get("accept") &&
    !request.headers.get("accept")?.includes("application/json")
  ) {
    return apiError("MCP requests must accept application/json.", 406);
  }

  const organizationId = await resolveOrganizationId(request);
  if (!organizationId) return apiError("Provide a valid organizationId in the MCP endpoint URL.");
  const authorization = await authorizeRequest(request, organizationId, ACTIONS.jobsSubmit);
  if (authorization instanceof Response) return authorization;
  if (authorization.source !== "api-key")
    return apiError("Use a Jobatarium producer API key.", 401);

  let body: unknown;
  try {
    body = await readJson(request, maxPayloadBytes + 16_384);
  } catch {
    return rpcError(null, -32700, "Parse error.");
  }

  const isBatch = Array.isArray(body);
  const messages: unknown[] = Array.isArray(body) ? body : [body];
  if (messages.length === 0) return rpcError(null, -32600, "Invalid Request.");
  const responses = (
    await Promise.all(messages.map((message) => handleRpcMessage(message, authorization)))
  ).filter((response): response is Record<string, unknown> => response !== null);

  if (responses.length === 0) return new Response(null, { status: 202, headers: mcpHeaders });
  return Response.json(isBatch ? responses : responses[0], { headers: mcpHeaders });
}
