import "server-only";

import { createHmac } from "node:crypto";
import type { Pool } from "pg";

const TRANSCRIPTION_HANDLER = "screens.transcriber.process";
const METADATA_HANDLER = "screens.session-metadata.process";
const MAX_ATTEMPTS = 20;
const MAX_ERROR_LENGTH = 500;

type PendingCallback = {
  id: string;
  organizationId: string;
  handler: string;
  state: "succeeded" | "failed";
  attemptNumber: number;
  attemptCount: number;
  payload: Record<string, unknown>;
  result: Record<string, unknown> | null;
  errorMessage: string | null;
};

function hasControlCharacters(value: string) {
  return [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code <= 0x1f || code === 0x7f;
  });
}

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
    !sourceKey ||
    typeof requesterId !== "string" ||
    !requesterId ||
    typeof sessionId !== "string" ||
    !/^\d{4}-\d{2}-\d{2} [^/\\]{1,180}$/.test(sessionId) ||
    hasControlCharacters(sessionId)
  ) {
    return null;
  }
  const group = sourceKey.split("/")[0];
  if (!group || group.includes("..") || group.includes("\\") || hasControlCharacters(group)) {
    return null;
  }
  return { group, requesterId, sessionId, sourceKey };
}

async function pendingCallbacks(pool: Pool, jobId?: string) {
  const values: unknown[] = [TRANSCRIPTION_HANDLER, METADATA_HANDLER, MAX_ATTEMPTS];
  const jobFilter = jobId ? ` AND candidate.id = $${values.push(jobId)}` : "";
  const result = await pool.query<PendingCallback>(
    `WITH candidates AS (
       SELECT j.id, j.organization_id AS "organizationId", j.handler, j.state,
              j.attempt_count AS "attemptCount", j.attempt_count AS "attemptNumber",
              j.payload, j.result, NULL::text AS "errorMessage"
       FROM jobs j
       WHERE j.handler = $1 AND j.state = 'succeeded'
         AND j.payload #>> '{systemConcepts,completionTarget}' = 'systemconcepts'
       UNION ALL
       SELECT j.id, j.organization_id AS "organizationId", j.handler,
              CASE WHEN ja.state = 'failed' THEN 'failed' ELSE 'succeeded' END AS state,
              j.attempt_count AS "attemptCount", ja.attempt_number AS "attemptNumber",
              j.payload,
              CASE WHEN ja.state = 'succeeded' THEN j.result ELSE NULL END AS result,
              ja.error_message AS "errorMessage"
       FROM jobs j
       JOIN job_attempts ja ON ja.job_id = j.id
       WHERE j.handler = $2
         AND j.payload #>> '{systemConcepts,completionTarget}' = 'systemconcepts'
         AND (ja.state = 'failed' OR (j.state = 'succeeded' AND ja.state = 'succeeded'
                                      AND ja.attempt_number = j.attempt_count))
     )
     SELECT candidate.* FROM candidates candidate
     WHERE candidate.payload #>> '{systemConcepts,requesterId}' IS NOT NULL
       AND candidate.payload #>> '{systemConcepts,sessionId}' IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM job_events delivered
         WHERE delivered.job_id = candidate.id
           AND delivered.event_type = 'systemconcepts_callback_delivered'
           AND COALESCE(NULLIF(delivered.details->>'attemptNumber', '')::int, 1) = candidate."attemptNumber"
       )
       AND (SELECT count(*)::int FROM job_events e
            WHERE e.job_id = candidate.id AND e.event_type = 'systemconcepts_callback_failed') < $3
       ${jobFilter}
     ORDER BY candidate.id, candidate."attemptNumber" ASC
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
  attemptNumber: number,
) {
  await pool.query(
    `INSERT INTO job_events (job_id, event_type, message, details)
     VALUES ($1, $2, $3, $4::jsonb)`,
    [jobId, eventType, message.slice(0, MAX_ERROR_LENGTH), JSON.stringify({ attemptNumber })],
  );
}

function metadataOutput(result: Record<string, unknown> | null) {
  const structuredContent = result?.structuredContent;
  const output =
    typeof structuredContent === "object" &&
    structuredContent !== null &&
    !Array.isArray(structuredContent)
      ? (structuredContent as Record<string, unknown>)
      : result;
  if (
    !output ||
    typeof output.summaryText !== "string" ||
    !output.summaryText.trim() ||
    !Array.isArray(output.tags) ||
    !output.tags.every((tag) => typeof tag === "string")
  ) {
    return null;
  }
  return { summaryText: output.summaryText, tags: output.tags as string[] };
}

function boundedError(message: string) {
  return message.slice(0, MAX_ERROR_LENGTH) || "Metadata processing failed.";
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
        "Job payload is missing valid System Concepts completion details.",
        job.attemptNumber,
      );
      return false;
    }
    return false;
  }

  let bodyValue: Record<string, unknown>;
  if (job.handler === TRANSCRIPTION_HANDLER) {
    // Keep the existing refresh notification contract unchanged.
    bodyValue = {
      jobId: job.id,
      organizationId: job.organizationId,
      requesterId: details.requesterId,
      group: details.group,
      sessionId: details.sessionId,
    };
  } else {
    const shared = {
      jobId: job.id,
      organizationId: job.organizationId,
      requesterId: details.requesterId,
      group: details.group,
      sessionId: details.sessionId,
      completionKind: "metadata",
    };
    if (job.state === "failed") {
      bodyValue = {
        ...shared,
        status: "failed",
        sourceKey: details.sourceKey,
        error: boundedError(job.errorMessage ?? "Metadata processing failed."),
      };
    } else {
      const output = metadataOutput(job.result);
      bodyValue = output
        ? { ...shared, status: "completed", ...output }
        : {
            ...shared,
            status: "failed",
            sourceKey: details.sourceKey,
            error: "Metadata job completed without a valid summaryText and tags result.",
          };
    }
  }

  const body = JSON.stringify(bodyValue);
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
      "System Concepts completion callback accepted.",
      job.attemptNumber,
    );
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed.";
    await recordCallbackEvent(
      pool,
      job.id,
      "systemconcepts_callback_failed",
      message,
      job.attemptNumber,
    );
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
