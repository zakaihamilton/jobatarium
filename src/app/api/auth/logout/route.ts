import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ORGANIZATION_COOKIE, revokeSession, SESSION_COOKIE } from "@/lib/perminister";

export const runtime = "nodejs";

export async function POST() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await revokeSession(token);
  const response = NextResponse.redirect(
    new URL("/login", process.env.JOBATARIUM_APP_ORIGIN ?? "http://localhost:3000"),
    303,
  );
  response.cookies.delete(SESSION_COOKIE);
  response.cookies.delete(ORGANIZATION_COOKIE);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
