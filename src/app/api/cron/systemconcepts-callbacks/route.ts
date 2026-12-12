import { getPool } from "@/db";
import { dispatchSystemConceptsCallbacks } from "@/lib/systemconcepts-callback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await dispatchSystemConceptsCallbacks(await getPool());
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
