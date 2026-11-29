import Link from "next/link";
import { AuthCard, AuthShell, ThemeControl } from "panel-frame-ui";
import { BrandMark } from "@/components/brand-mark";
import { getPerministerConfig } from "@/lib/perminister";
import { safeReturnTo } from "@/lib/perminister-sso";

export const metadata = { title: "Sign in" };

const messages: Record<string, string> = {
  setup:
    "Perminister sign-in is not configured yet. Add the app client credentials and origin to your environment.",
  denied: "Sign-in was cancelled. You can try again when you are ready.",
  callback: "Perminister could not complete this sign-in. Please try again.",
  access:
    "This Perminister account does not have Jobatarium access in an organization. Ask an organization admin for an invite.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const errorValue = Array.isArray(query.error) ? query.error[0] : query.error;
  const nextValue = Array.isArray(query.next) ? query.next[0] : query.next;
  const next = safeReturnTo(nextValue);
  const setup = !getPerministerConfig();
  const signInHref = `/api/auth/perminister/start${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  return (
    <div className="login-shell">
      <AuthShell
        brand={
          <Link href="/" className="login-brand">
            <BrandMark className="brand-mark" />
            <span>Jobatarium</span>
          </Link>
        }
        utility={<ThemeControl label="Theme" />}
        aside={
          <div className="login-aside">
            <span className="eyebrow">Local jobs, visible progress</span>
            <h1>Run work where your tools already live.</h1>
            <p>
              Queue jobs from a dashboard or API. Your local worker uses approved handlers and sends
              each result back here.
            </p>
          </div>
        }
        footer={
          <span className="login-footnote">
            Invite-only access through Perminister. Jobatarium never runs submitted shell commands.
          </span>
        }
      >
        <AuthCard className="login-card">
          <div className="login-card-heading">
            <span className="eyebrow">Welcome</span>
            <h2>Sign in to Jobatarium</h2>
            <p>Use your organization’s Perminister account.</p>
          </div>
          {errorValue && messages[errorValue] ? (
            <div className="login-error" role="alert">
              {messages[errorValue]}
            </div>
          ) : null}
          {setup ? (
            <div className="login-error" role="status">
              {messages.setup}
            </div>
          ) : null}
          <div className="login-actions">
            <Link
              className={`login-continue${setup ? " is-disabled" : ""}`}
              href={setup ? "#" : signInHref}
              aria-disabled={setup || undefined}
              tabIndex={setup ? -1 : undefined}
            >
              Continue with Perminister <span aria-hidden="true">→</span>
            </Link>
            <p className="login-footnote">
              New here? Ask an organization owner to invite your account to the Jobatarium product.
            </p>
          </div>
        </AuthCard>
      </AuthShell>
    </div>
  );
}
