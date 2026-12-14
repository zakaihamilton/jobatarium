export const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export function apiError(message: string, status = 400) {
  return Response.json({ error: message }, { status, headers: NO_STORE_HEADERS });
}

export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function readJsonObject(
  request: Request,
  options: { maxBytes?: number; invalidBodyMessage?: string } = {},
) {
  let body: unknown;
  try {
    body = await readJson(request, options.maxBytes);
  } catch (error) {
    return apiError(
      error instanceof Error ? error.message : (options.invalidBodyMessage ?? "Invalid JSON body."),
    );
  }
  return isJsonObject(body) ? body : apiError("Provide a JSON object.");
}

export async function readJson(request: Request, maxBytes = 1024 * 1024): Promise<unknown> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > maxBytes) throw new Error("Request body is too large.");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("A JSON request body is required.");
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("Request body is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const text = new TextDecoder().decode(Buffer.concat(chunks));
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error("Request body must contain valid JSON.");
  }
}
