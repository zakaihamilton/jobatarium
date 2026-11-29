export const ACTIONS = {
  jobsRead: "jobatarium:jobs:read",
  jobsSubmit: "jobatarium:jobs:submit",
  jobsClaim: "jobatarium:jobs:claim",
  jobsReport: "jobatarium:jobs:report",
  jobsManage: "jobatarium:jobs:manage",
  workersManage: "jobatarium:workers:manage",
  workersHeartbeat: "jobatarium:workers:heartbeat",
  settingsManage: "jobatarium:settings:manage",
} as const;

export const WORKER_KEY_ACTIONS = [
  ACTIONS.jobsClaim,
  ACTIONS.jobsReport,
  ACTIONS.workersHeartbeat,
] as const;
