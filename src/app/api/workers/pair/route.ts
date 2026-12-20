import { getPool } from "@/db";
import { apiError, NO_STORE_HEADERS, readJsonObject } from "@/lib/api-response";
import { consumeWorkerPairingCode } from "@/lib/worker-pairing";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = await readJsonObject(request, { maxBytes: 4 * 1024 });
  if (body instanceof Response) return body;
  const code = body.code;
  if (typeof code !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(code)) {
    return apiError("Provide a valid worker pairing code.");
  }
  try {
    const pairing = await consumeWorkerPairingCode(await getPool(), code);
    if (!pairing) return apiError("Pairing code is invalid, expired, or already used.", 401);
    return Response.json(pairing, { headers: NO_STORE_HEADERS });
  } catch {
    return apiError("Could not complete worker pairing.", 500);
  }
}
