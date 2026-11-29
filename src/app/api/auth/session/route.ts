import { cookies } from "next/headers";
import { apiError, NO_STORE_HEADERS } from "@/lib/api-response";
import { getCurrentSession, jobatariumOrganizations, SESSION_COOKIE } from "@/lib/perminister";

export const runtime = "nodejs";

export async function GET() {
  const session = await getCurrentSession();
  if (!session) {
    const response = apiError("Sign in to continue.", 401);
    (await cookies()).delete(SESSION_COOKIE);
    return response;
  }
  const organizations = jobatariumOrganizations(session);
  return Response.json(
    {
      authenticated: true,
      account: session.account,
      organizations,
      session: session.session,
    },
    { headers: NO_STORE_HEADERS },
  );
}
