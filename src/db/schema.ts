import {
  bigint,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const workers = pgTable(
  "workers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    servicePrincipalId: varchar("service_principal_id", { length: 128 }).notNull(),
    apiKeyId: varchar("api_key_id", { length: 128 }),
    name: varchar("name", { length: 120 }).notNull(),
    status: varchar("status", { length: 24 }).notNull().default("active"),
    capabilities: jsonb("capabilities").$type<string[]>().notNull().default([]),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("workers_organization_idx").on(table.organizationId),
    uniqueIndex("workers_principal_unique").on(table.servicePrincipalId),
  ],
);

export const queueRuns = pgTable(
  "queue_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    completedJobCount: integer("completed_job_count").notNull().default(0),
    totalExecutionMs: bigint("total_execution_ms", { mode: "number" }).notNull().default(0),
  },
  (table) => [
    index("queue_runs_organization_started_idx").on(table.organizationId, table.startedAt),
  ],
);

export const queueRunJobStats = pgTable(
  "queue_run_job_stats",
  {
    queueRunId: uuid("queue_run_id")
      .notNull()
      .references(() => queueRuns.id, { onDelete: "cascade" }),
    jobId: uuid("job_id").notNull(),
    executionMs: bigint("execution_ms", { mode: "number" }).notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.queueRunId, table.jobId] })],
);

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    queueRunId: uuid("queue_run_id").references(() => queueRuns.id, { onDelete: "set null" }),
    targetWorkerId: uuid("target_worker_id").references(() => workers.id, { onDelete: "set null" }),
    createdBySubjectId: varchar("created_by_subject_id", { length: 128 }),
    createdByPrincipalId: varchar("created_by_principal_id", { length: 128 }),
    handler: varchar("handler", { length: 128 }).notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    state: varchar("state", { length: 24 }).notNull().default("queued"),
    result: jsonb("result").$type<Record<string, unknown> | null>(),
    progress: jsonb("progress").$type<Record<string, unknown> | null>(),
    errorMessage: text("error_message"),
    cancelRequestedAt: timestamp("cancel_requested_at", { withTimezone: true }),
    attemptCount: integer("attempt_count").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    leaseTokenHash: varchar("lease_token_hash", { length: 64 }),
    claimedByWorkerId: uuid("claimed_by_worker_id").references(() => workers.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    terminalAt: timestamp("terminal_at", { withTimezone: true }),
    idempotencyKey: varchar("idempotency_key", { length: 128 }),
  },
  (table) => [
    index("jobs_org_state_available_idx").on(table.organizationId, table.state, table.availableAt),
    index("jobs_org_created_idx").on(table.organizationId, table.createdAt),
    index("jobs_target_state_idx").on(table.targetWorkerId, table.state),
    index("jobs_lease_expiry_idx").on(table.leaseExpiresAt),
    uniqueIndex("jobs_idempotency_unique").on(table.organizationId, table.idempotencyKey),
  ],
);

export const jobAttempts = pgTable(
  "job_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    queueRunId: uuid("queue_run_id").references(() => queueRuns.id, { onDelete: "set null" }),
    workerId: uuid("worker_id").references(() => workers.id, { onDelete: "set null" }),
    attemptNumber: integer("attempt_number").notNull(),
    state: varchar("state", { length: 24 }).notNull().default("running"),
    progress: jsonb("progress").$type<Record<string, unknown> | null>(),
    errorMessage: text("error_message"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("job_attempts_job_idx").on(table.jobId, table.attemptNumber),
    index("job_attempts_worker_idx").on(table.workerId, table.startedAt),
    index("job_attempts_queue_run_idx").on(table.queueRunId),
  ],
);

export const artifacts = pgTable(
  "artifacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    jobId: uuid("job_id").references(() => jobs.id, { onDelete: "cascade" }),
    direction: varchar("direction", { length: 16 }).notNull(),
    state: varchar("state", { length: 24 }).notNull().default("uploading"),
    objectKey: text("object_key").notNull(),
    multipartUploadId: text("multipart_upload_id"),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    contentType: varchar("content_type", { length: 255 }).notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    checksumSha256: varchar("checksum_sha256", { length: 64 }),
    uploadedBySubjectId: varchar("uploaded_by_subject_id", { length: 128 }),
    uploadedByWorkerId: uuid("uploaded_by_worker_id").references(() => workers.id, {
      onDelete: "set null",
    }),
    uploadExpiresAt: timestamp("upload_expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("artifacts_org_job_idx").on(table.organizationId, table.jobId),
    index("artifacts_upload_expiry_idx").on(table.uploadExpiresAt),
  ],
);

export const organizationSettings = pgTable("organization_settings", {
  organizationId: uuid("organization_id").primaryKey(),
  retentionDays: integer("retention_days").notNull().default(90),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const artifactDeletionQueue = pgTable(
  "artifact_deletion_queue",
  {
    objectKey: text("object_key").primaryKey(),
    multipartUploadId: text("multipart_upload_id"),
    queuedAt: timestamp("queued_at", { withTimezone: true }).notNull().defaultNow(),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
  },
  (table) => [index("artifact_deletion_queue_queued_idx").on(table.queuedAt)],
);

export const jobEvents = pgTable(
  "job_events",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    eventType: varchar("event_type", { length: 48 }).notNull(),
    message: varchar("message", { length: 512 }),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("job_events_job_created_idx").on(table.jobId, table.createdAt)],
);
