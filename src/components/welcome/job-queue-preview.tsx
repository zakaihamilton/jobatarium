import styles from "@/app/welcome.module.css";
import { BrandMark } from "@/components/brand-mark";

const sampleJobs = [
  {
    title: "Summarize release notes",
    handler: "ollama.generate",
    state: "Running",
    stateClass: styles.statusRunning,
  },
  {
    title: "Search project notes",
    handler: "mcp.notes.search",
    state: "Queued",
    stateClass: styles.statusQueued,
  },
  {
    title: "Echo a test payload",
    handler: "demo.echo",
    state: "Complete",
    stateClass: styles.statusComplete,
  },
] as const;

export function JobQueuePreview() {
  return (
    <section
      aria-label="Illustrative sample of the Jobatarium job queue"
      className={styles.previewCard}
    >
      <header className={styles.previewHeader}>
        <div className={styles.previewBrand}>
          <BrandMark className={styles.previewBrandMark} />
          <div>
            <p className={styles.previewKicker}>Jobatarium / Queue</p>
            <h2 className={styles.previewTitle}>Recent jobs</h2>
          </div>
        </div>
        <span className={styles.sampleBadge}>Example data</span>
      </header>

      <ul className={styles.jobList}>
        {sampleJobs.map((job) => (
          <li className={styles.jobRow} key={job.title}>
            <div className={styles.jobMain}>
              <span className={styles.jobName}>{job.title}</span>
              <code className={styles.jobHandler}>{job.handler}</code>
            </div>
            <span className={`${styles.jobState} ${job.stateClass}`}>
              <i aria-hidden="true" />
              {job.state}
            </span>
          </li>
        ))}
      </ul>

      <p className={styles.previewFootnote}>
        A worker runs only handlers configured on that machine.
      </p>
    </section>
  );
}
