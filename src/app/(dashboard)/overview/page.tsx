import { QueueProgressDashboard } from "@/components/dashboard/queue-progress-dashboard";
import { getPool } from "@/db";
import { requireDashboardContext } from "@/lib/dashboard-context";
import { getQueueOverview } from "@/lib/queue-overview";

export const metadata = { title: "Overview" };

export default async function OverviewPage() {
  const { organization } = await requireDashboardContext();
  const pool = await getPool();
  const [overview, workers] = await Promise.all([
    getQueueOverview(pool, organization.organizationId),
    pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM workers
       WHERE organization_id = $1 AND status = 'active'
         AND last_seen_at > now() - interval '5 minutes'`,
      [organization.organizationId],
    ),
  ]);

  return (
    <QueueProgressDashboard
      overview={overview}
      eligibleWorkers={workers.rows[0]?.count ?? 0}
      serverNow={Date.now()}
    />
  );
}
