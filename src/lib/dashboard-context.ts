import "server-only";

import { redirect } from "next/navigation";
import { ACTIONS } from "./actions";
import {
  authorizeServiceCall,
  getCurrentSession,
  getSelectedOrganization,
  type PerministerOrganization,
  type PerministerSession,
} from "./perminister";

export async function requireDashboardContext(action: string = ACTIONS.jobsRead): Promise<{
  session: PerministerSession;
  organization: PerministerOrganization;
}> {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  const organization = await getSelectedOrganization(session);
  if (!organization) redirect("/login?error=access");
  const access = await authorizeServiceCall(session.token, organization.organizationId, action);
  if (access instanceof Response) redirect("/login?error=access");
  return { session, organization };
}
