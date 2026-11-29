import { type NextRequest, NextResponse } from "next/server";
import { getPerministerConfig } from "@/lib/perminister";
import {
  createPerministerSsoTransaction,
  perministerSsoCookieName,
  safeReturnTo,
  sealPerministerSsoTransaction,
} from "@/lib/perminister-sso";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const config = getPerministerConfig();
  const next = safeReturnTo(request.nextUrl.searchParams.get("next"));
  if (!config) {
    const response = NextResponse.redirect(new URL("/login?error=setup", request.nextUrl.origin));
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  const generated = createPerministerSsoTransaction();
  const redirectUri = new URL("/auth/perminister/callback", config.appOrigin).toString();
  const authorizeUrl = new URL("/oauth/authorize", config.baseUrl);
  authorizeUrl.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid profile email perminister_api",
    state: generated.state,
    nonce: generated.nonce,
    code_challenge: generated.challenge,
    code_challenge_method: "S256",
  }).toString();

  const cookieName = perministerSsoCookieName(generated.state);
  if (!cookieName) return NextResponse.redirect(new URL("/login?error=setup", config.appOrigin));
  const transaction = {
    state: generated.state,
    verifier: generated.verifier,
    nonce: generated.nonce,
    redirectUri,
    returnTo: next,
  };
  const response = NextResponse.redirect(authorizeUrl, 302);
  response.cookies.set(
    cookieName,
    sealPerministerSsoTransaction(transaction, config.clientSecret),
    {
      httpOnly: true,
      secure: config.appOrigin.startsWith("https:"),
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    },
  );
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
