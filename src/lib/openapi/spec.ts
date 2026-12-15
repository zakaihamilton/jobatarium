export interface OpenApiDocument {
  openapi: "3.1.0";
  info: { title: string; version: string; description: string };
  servers: Array<{ url: string; description: string }>;
  components: {
    securitySchemes: Record<string, Record<string, unknown>>;
    parameters: Record<string, Record<string, unknown>>;
    schemas: Record<string, Record<string, unknown>>;
  };
  paths: Record<string, Record<string, unknown>>;
}

const STANDARD_JSON_RESPONSES = {
  "200": {
    description: "Success",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/GenericJsonObject" },
      },
    },
  },
  "400": {
    description: "Error response",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ErrorResponse" },
      },
    },
  },
};

const OPTIONAL_JSON_REQUEST_BODY = {
  required: false,
  content: {
    "application/json": {
      schema: { $ref: "#/components/schemas/GenericJsonObject" },
    },
  },
};

const BEARER_SECURITY = [{ BearerAuth: [] }];
const pathParameter = (name: string) => ({
  name,
  in: "path",
  required: true,
  schema: { type: "string" },
});

const SPEC: OpenApiDocument = {
  openapi: "3.1.0",
  info: {
    title: "Jobatarium API",
    version: "0.1.0",
    description:
      "Durable queue, worker orchestration, and artifact transfer API for local-machine execution.",
  },
  servers: [
    {
      url: "/",
      description: "Current jobatarium host",
    },
  ],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Perminister session JWT or service API key.",
      },
    },
    parameters: {
      XTraceId: {
        name: "X-Trace-Id",
        in: "header",
        required: false,
        description: "Optional cross-block correlation trace identifier.",
        schema: {
          type: "string",
          maxLength: 128,
        },
      },
      IdempotencyKey: {
        name: "Idempotency-Key",
        in: "header",
        required: false,
        description:
          "Optional caller-supplied key to safely retry mutating requests without duplicating side effects.",
        schema: {
          type: "string",
          minLength: 1,
          maxLength: 255,
        },
      },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        required: ["type", "title", "status", "retryable"],
        properties: {
          type: {
            type: "string",
            description: "URI reference identifying the problem type (RFC 9457).",
          },
          title: {
            type: "string",
            description: "Short, human-readable summary of the problem type.",
          },
          status: {
            type: "integer",
            description: "HTTP status code.",
          },
          detail: {
            type: "string",
            description: "Human-readable explanation specific to this occurrence.",
          },
          instance: {
            type: "string",
            description: "URI reference identifying the specific occurrence.",
          },
          retryable: {
            type: "boolean",
            description: "Whether the caller may safely retry the request.",
          },
          traceId: {
            type: "string",
            description: "Correlation trace ID (mirrors X-Trace-Id).",
          },
          error: {
            type: "string",
            description: "Legacy/compact error message alias.",
          },
        },
      },
      GenericJsonObject: {
        type: "object",
        additionalProperties: true,
      },
    },
  },
  paths: {
    "/api/artifacts": {
      post: {
        operationId: "postArtifacts",
        summary: "POST /api/artifacts",
        tags: ["Artifacts"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/artifacts/{artifactId}/complete": {
      post: {
        operationId: "postArtifactsArtifactIdComplete",
        summary: "POST /api/artifacts/{artifactId}/complete",
        tags: ["Artifacts"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          pathParameter("artifactId"),
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/artifacts/{artifactId}/download": {
      get: {
        operationId: "getArtifactsArtifactIdDownload",
        summary: "GET /api/artifacts/{artifactId}/download",
        tags: ["Artifacts"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          pathParameter("artifactId"),
        ],
        responses: STANDARD_JSON_RESPONSES,
        security: BEARER_SECURITY,
      },
    },
    "/api/artifacts/{artifactId}/parts": {
      post: {
        operationId: "postArtifactsArtifactIdParts",
        summary: "POST /api/artifacts/{artifactId}/parts",
        tags: ["Artifacts"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          pathParameter("artifactId"),
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/auth/logout": {
      post: {
        operationId: "postAuthLogout",
        summary: "POST /api/auth/logout",
        tags: ["Auth"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/auth/perminister/start": {
      get: {
        operationId: "getAuthPerministerStart",
        summary: "GET /api/auth/perminister/start",
        tags: ["Auth"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        security: BEARER_SECURITY,
      },
    },
    "/api/auth/session": {
      get: {
        operationId: "getAuthSession",
        summary: "GET /api/auth/session",
        tags: ["Auth"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        security: BEARER_SECURITY,
      },
    },
    "/api/cron/retention": {
      get: {
        operationId: "getCronRetention",
        summary: "GET /api/cron/retention",
        tags: ["Cron"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        security: BEARER_SECURITY,
      },
      post: {
        operationId: "postCronRetention",
        summary: "POST /api/cron/retention",
        tags: ["Cron"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/health/live": {
      get: {
        operationId: "getHealthLive",
        summary: "GET /api/health/live",
        tags: ["System"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
      },
    },
    "/api/health/ready": {
      get: {
        operationId: "getHealthReady",
        summary: "GET /api/health/ready",
        tags: ["System"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
      },
    },
    "/api/jobs": {
      get: {
        operationId: "getJobs",
        summary: "GET /api/jobs",
        tags: ["Jobs"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        security: BEARER_SECURITY,
      },
      post: {
        operationId: "postJobs",
        summary: "POST /api/jobs",
        tags: ["Jobs"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/mcp": {
      post: {
        operationId: "postMcp",
        summary: "MCP Streamable HTTP endpoint",
        description:
          "JSON-RPC endpoint for MCP clients. Accepts a single message or a batch. Supports initialize, tools/list, ping, and tools/call for list_handlers, submit_job, and get_job. The organization-scoped producer key requires jobatarium:jobs:submit.",
        tags: ["MCP"],
        parameters: [
          {
            name: "organizationId",
            in: "query",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
          {
            name: "MCP-Protocol-Version",
            in: "header",
            required: false,
            schema: { type: "string", const: "2025-06-18" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                oneOf: [
                  { $ref: "#/components/schemas/GenericJsonObject" },
                  {
                    type: "array",
                    items: { $ref: "#/components/schemas/GenericJsonObject" },
                  },
                ],
              },
              example: {
                jsonrpc: "2.0",
                id: 1,
                method: "tools/call",
                params: {
                  name: "submit_job",
                  arguments: { handler: "demo.echo", payload: { message: "hello" } },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "MCP JSON-RPC response",
            content: {
              "application/json": {
                schema: {
                  oneOf: [
                    { $ref: "#/components/schemas/GenericJsonObject" },
                    {
                      type: "array",
                      items: { $ref: "#/components/schemas/GenericJsonObject" },
                    },
                  ],
                },
              },
            },
          },
          "202": { description: "MCP notification accepted" },
          "401": { description: "Missing or invalid producer credential" },
        },
        security: BEARER_SECURITY,
      },
    },
    "/api/jobs/{jobId}": {
      get: {
        operationId: "getJobsJobId",
        summary: "GET /api/jobs/{jobId}",
        tags: ["Jobs"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          pathParameter("jobId"),
        ],
        responses: STANDARD_JSON_RESPONSES,
        security: BEARER_SECURITY,
      },
    },
    "/api/jobs/{jobId}/retry": {
      post: {
        operationId: "postJobsJobIdRetry",
        summary: "POST /api/jobs/{jobId}/retry",
        tags: ["Jobs"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          pathParameter("jobId"),
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/openapi.json": {
      get: {
        operationId: "getOpenapijson",
        summary: "GET /api/openapi.json",
        tags: ["System"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
      },
    },
    "/api/organizations/select": {
      post: {
        operationId: "postOrganizationsSelect",
        summary: "POST /api/organizations/select",
        tags: ["Organizations"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/producer-keys": {
      post: {
        operationId: "postProducerkeys",
        summary: "POST /api/producer-keys",
        tags: ["Producer Keys"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/settings": {
      get: {
        operationId: "getSettings",
        summary: "GET /api/settings",
        tags: ["Settings"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        security: BEARER_SECURITY,
      },
      patch: {
        operationId: "patchSettings",
        summary: "PATCH /api/settings",
        tags: ["Settings"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/worker/heartbeat": {
      post: {
        operationId: "postWorkerHeartbeat",
        summary: "POST /api/worker/heartbeat",
        tags: ["Worker"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/worker/jobs/claim": {
      post: {
        operationId: "postWorkerJobsClaim",
        summary: "POST /api/worker/jobs/claim",
        tags: ["Worker"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/worker/jobs/{jobId}/complete": {
      post: {
        operationId: "postWorkerJobsJobIdComplete",
        summary: "POST /api/worker/jobs/{jobId}/complete",
        tags: ["Worker"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          pathParameter("jobId"),
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/worker/jobs/{jobId}/fail": {
      post: {
        operationId: "postWorkerJobsJobIdFail",
        summary: "POST /api/worker/jobs/{jobId}/fail",
        tags: ["Worker"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          pathParameter("jobId"),
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/worker/jobs/{jobId}/heartbeat": {
      post: {
        operationId: "postWorkerJobsJobIdHeartbeat",
        summary: "POST /api/worker/jobs/{jobId}/heartbeat",
        tags: ["Worker"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          pathParameter("jobId"),
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/workers": {
      get: {
        operationId: "getWorkers",
        summary: "GET /api/workers",
        tags: ["Workers"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        security: BEARER_SECURITY,
      },
      post: {
        operationId: "postWorkers",
        summary: "POST /api/workers",
        tags: ["Workers"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
    "/api/workers/{workerId}": {
      delete: {
        operationId: "deleteWorkersWorkerId",
        summary: "DELETE /api/workers/{workerId}",
        tags: ["Workers"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          pathParameter("workerId"),
        ],
        responses: STANDARD_JSON_RESPONSES,
        security: BEARER_SECURITY,
      },
      patch: {
        operationId: "patchWorkersWorkerId",
        summary: "PATCH /api/workers/{workerId}",
        tags: ["Workers"],
        parameters: [
          {
            $ref: "#/components/parameters/XTraceId",
          },
          pathParameter("workerId"),
          {
            $ref: "#/components/parameters/IdempotencyKey",
          },
        ],
        responses: STANDARD_JSON_RESPONSES,
        requestBody: OPTIONAL_JSON_REQUEST_BODY,
        security: BEARER_SECURITY,
      },
    },
  },
};

export function buildOpenApiSpec(): OpenApiDocument {
  return SPEC;
}
