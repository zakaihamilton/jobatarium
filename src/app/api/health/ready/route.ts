import { getPool } from "@/db";

export const runtime = "nodejs";

export async function GET() {
  try {
    await (await getPool()).query("SELECT 1");
    return Response.json({ status: "ready" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
