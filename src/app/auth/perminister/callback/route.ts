import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import {
  getPerministerConfig,
  jobatariumOrganizations,
  ORGANIZATION_COOKIE,
  SESSION_COOKIE,
  validateSession,
} from "@/lib/perminister";
import { exchangePerministerOidcCode } from "@/lib/perminister-oidc";
import {
  matchesPerministerSsoState,
  perministerSsoCookieName,
  readPerministerSsoTransaction,
  safeReturnTo,
} from "@/lib/perminister-sso";

export const runtime = "nodejs";

function loginError(
  request: NextRequest,
  code: string,
  state = "",
  returnTo: string | null = null,
) {
  const config = getPerministerConfig();
  const origin = config?.appOrigin ?? request.nextUrl.origin;
  const query = new URLSearchParams({ error: code });
  const safeNext = safeReturnTo(returnTo);
  if (safeNext) query.set("next", safeNext);
  const response = NextResponse.redirect(new URL(`/login?${query}`, origin));
  const cookieName = perministerSsoCookieName(state);
  if (cookieName) response.cookies.delete(cookieName);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export async function GET(request: NextRequest) {
  const config = getPerministerConfig();
  if (!config) return loginError(request, "setup");
  const query = request.nextUrl.searchParams;
  const state = query.get("state") ?? "";
  if (query.getAll("state").length !== 1) return loginError(request, "callback", state);
  const cookieName = perministerSsoCookieName(state);
  if (!cookieName) return loginError(request, "callback", state);

  const cookieJar = await cookies();
  const transaction = readPerministerSsoTransaction(
    cookieJar.get(cookieName)?.value,
    config.clientSecret,
  );
  if (!transaction || !matchesPerministerSsoState(transaction.state, state)) {
    return loginError(request, "callback", state);
  }
  if (query.has("error")) return loginError(request, "denied", state, transaction.returnTo);
  const codes = query.getAll("code");
  if (codes.length !== 1 || !codes[0] || codes[0].length > 2048) {
    return loginError(request, "callback", state, transaction.returnTo);
  }

  let grant: { accessToken: string; expiresAt: string };
  try {
    grant = await exchangePerministerOidcCode({
      baseUrl: config.baseUrl,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      code: codes[0],
      codeVerifier: transaction.verifier,
      nonce: transaction.nonce,
      redirectUri: transaction.redirectUri,
    });
  } catch {
    return loginError(request, "callback", state, transaction.returnTo);
  }

  const session = await validateSession(grant.accessToken, config);
  if (!session) return loginError(request, "callback", state, transaction.returnTo);
  const organizations = jobatariumOrganizations({ ...session, token: grant.accessToken });
  const currentOrgId = cookieJar.get(ORGANIZATION_COOKIE)?.value?.toLowerCase();
  const selected =
    organizations.find((item) => item.organizationId.toLowerCase() === currentOrgId) ??
    organizations[0];
  if (!selected) return loginError(request, "access", state, transaction.returnTo);

  const expiresAt = Date.parse(session.session.expiresAt);
  const maxAge = Math.floor((expiresAt - Date.now()) / 1000);
  if (!Number.isFinite(expiresAt) || maxAge <= 0) {
    return loginError(request, "callback", state, transaction.returnTo);
  }
  const response = NextResponse.redirect(
    new URL(safeReturnTo(transaction.returnTo) ?? "/overview", config.appOrigin),
    303,
  );
  const cookieOptions = {
    httpOnly: true,
    secure: config.appOrigin.startsWith("https:"),
    sameSite: "lax" as const,
    path: "/",
  };
  response.cookies.set(SESSION_COOKIE, grant.accessToken, {
    ...cookieOptions,
    maxAge,
    expires: new Date(expiresAt),
  });
  response.cookies.set(ORGANIZATION_COOKIE, selected.organizationId, {
    ...cookieOptions,
    maxAge: 60 * 60 * 24 * 365,
  });
  response.cookies.delete(cookieName);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
