import { redirect } from "next/navigation";
import { DashboardShell, ThemeControl } from "panel-frame-ui";
import { BrandMark } from "@/components/brand-mark";
import { getCurrentSession, getSelectedOrganization } from "@/lib/perminister";
import { Navigation } from "./navigation";
import { OrganizationPicker } from "./organization-picker";

export async function DashboardFrame({ children }: { children: React.ReactNode }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  const organization = await getSelectedOrganization(session);
  if (!organization) redirect("/login?error=access");
  const organizations = session.organizations.filter(
    (item) => item.productId.toLowerCase() === "jobatarium",
  );
  return (
    <DashboardShell
      brand={
        <span className="brand-lockup">
          <BrandMark className="brand-mark" />
          <span>Jobatarium</span>
        </span>
      }
      navigation={<Navigation />}
      sidebarContext={
        <OrganizationPicker
          organizations={organizations}
          selectedId={organization.organizationId}
        />
      }
      sidebarFooter={
        <div className="sidebar-user">
          <span className="avatar">
            {(session.account.firstName?.[0] ?? session.account.email?.[0] ?? "J").toUpperCase()}
          </span>
          <span className="sidebar-user-copy">
            <strong>{session.account.firstName || session.account.username || "Account"}</strong>
            <small>{session.account.email}</small>
          </span>
        </div>
      }
      toolbar={
        <div className="toolbar-inner">
          <div className="toolbar-org">{organization.organizationName}</div>
          <div className="toolbar-actions">
            <ThemeControl label="Theme" />
            <form action="/api/auth/logout" method="post">
              <button className="toolbar-signout" type="submit">
                Sign out
              </button>
            </form>
          </div>
        </div>
      }
    >
      {children}
    </DashboardShell>
  );
}
