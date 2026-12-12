import "server-only";

import { createHmac } from "node:crypto";
import type { Pool } from "pg";

const HANDLER = "screens.transcriber.process";
const MAX_ATTEMPTS = 20;

type PendingCallback = {
  id: string;
  organizationId: string;
  attemptCount: number;
  payload: Record<string, unknown>;
};

function callbackDetails(job: PendingCallback) {
  const values = job.payload.systemConcepts;
  if (!values || typeof values !== "object" || Array.isArray(values)) return null;
  const details = values as Record<string, unknown>;
  const args = job.payload.arguments;
  if (!args || typeof args !== "object" || Array.isArray(args)) return null;
  const sourceKey = (args as Record<string, unknown>).sourceKey;
  const requesterId = details.requesterId;
  const sessionId = details.sessionId;
  if (
    details.completionTarget !== "systemconcepts" ||
    typeof sourceKey !== "string" ||
    typeof requesterId !== "string" ||
    !requesterId ||
    typeof sessionId !== "string" ||
    !/^\d{4}-\d{2}-\d{2} [^/\\\u0000-\u001f\u007f]{1,180}$/.test(sessionId)
  ) {
    return null;
  }
  const group = sourceKey.split("/")[0];
  if (!group || group.includes("..") || /[\\\u0000-\u001f\u007f]/.test(group)) {
    return null;
  }
  return { group, requesterId, sessionId };
}

async function pendingCallbacks(pool: Pool, jobId?: string) {
  const values: unknown[] = [HANDLER, MAX_ATTEMPTS];
  const jobFilter = jobId ? ` AND j.id = $${values.push(jobId)}` : "";
  const result = await pool.query<PendingCallback>(
    `SELECT j.id, j.organization_id AS "organizationId",
                j.attempt_count AS "attemptCount", j.payload
		 FROM jobs j
		 WHERE j.state = 'succeeded' AND j.handler = $1
		   AND j.payload #>> '{systemConcepts,completionTarget}' = 'systemconcepts'
		   AND j.payload #>> '{systemConcepts,requesterId}' IS NOT NULL
		   AND j.payload #>> '{systemConcepts,sessionId}' IS NOT NULL
		   AND NOT EXISTS (
		     SELECT 1 FROM job_events delivered
		     WHERE delivered.job_id = j.id
		       AND delivered.event_type = 'systemconcepts_callback_delivered'
		       AND COALESCE(NULLIF(delivered.details->>'attemptNumber', '')::int, 1) = j.attempt_count
		   )
		   AND (SELECT count(*)::int FROM job_events e
		        WHERE e.job_id = j.id AND e.event_type = 'systemconcepts_callback_failed') < $2
		   ${jobFilter}
		 ORDER BY j.finished_at ASC NULLS LAST
		 LIMIT 10`,
    values,
  );
  return result.rows;
}

async function recordCallbackEvent(
  pool: Pool,
  jobId: string,
  eventType: "systemconcepts_callback_delivered" | "systemconcepts_callback_failed",
  message: string,
  details: Record<string, unknown> = {},
) {
  await pool.query(
    `INSERT INTO job_events (job_id, event_type, message, details)
		 VALUES ($1, $2, $3, $4::jsonb)`,
    [jobId, eventType, message.slice(0, 500), JSON.stringify(details)],
  );
}

async function deliverOne(pool: Pool, job: PendingCallback) {
  const details = callbackDetails(job);
  const url = process.env.SYSTEMCONCEPTS_JOBATARIUM_CALLBACK_URL?.trim();
  const secret = process.env.SYSTEMCONCEPTS_JOBATARIUM_CALLBACK_SECRET?.trim();
  if (!details || !url || !secret) {
    if (!details) {
      await recordCallbackEvent(
        pool,
        job.id,
        "systemconcepts_callback_failed",
        "Job payload is missing valid System Concepts refresh details.",
      );
      return false;
    }
    return false;
  }

  const body = JSON.stringify({
    jobId: job.id,
    organizationId: job.organizationId,
    requesterId: details.requesterId,
    group: details.group,
    sessionId: details.sessionId,
  });
  const signature = createHmac("sha256", secret).update(body).digest("hex");
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-jobatarium-signature": `sha256=${signature}`,
      },
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await recordCallbackEvent(
      pool,
      job.id,
      "systemconcepts_callback_delivered",
      "System Concepts refresh notification accepted.",
      { attemptNumber: job.attemptCount },
    );
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed.";
    await recordCallbackEvent(pool, job.id, "systemconcepts_callback_failed", message, {
      attemptNumber: job.attemptCount,
    });
    return false;
  }
}

export async function dispatchSystemConceptsCallbacks(pool: Pool, jobId?: string) {
  const jobs = await pendingCallbacks(pool, jobId);
  let delivered = 0;
  for (const job of jobs) {
    if (await deliverOne(pool, job)) delivered += 1;
  }
  return { checked: jobs.length, delivered };
}
