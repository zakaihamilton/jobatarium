import styles from "@/app/welcome.module.css";

const sampleJobs = [
  {
    title: "Summarize release notes",
    handler: "ollama.generate",
    state: "Running",
    stateClass: styles.statusRunning,
    worker: "studio-mac",
    time: "02:14",
  },
  {
    title: "Search project notes",
    handler: "mcp.notes.search",
    state: "Queued",
    stateClass: styles.statusQueued,
    worker: "Waiting for worker",
    time: "00:08",
  },
  {
    title: "Echo a test payload",
    handler: "demo.echo",
    state: "Complete",
    stateClass: styles.statusComplete,
    worker: "studio-mac",
    time: "00:03",
  },
] as const;

export function JobQueuePreview() {
  return (
    <section aria-label="Illustrative Jobatarium dashboard preview" className={styles.previewCard}>
      <div className={styles.previewTop}>
        <span aria-hidden="true" className={styles.windowDots}>
          <i />
          <i />
          <i />
        </span>
        <span className={styles.previewTopLabel}>JOBATARIUM / JOBS</span>
        <span className={styles.previewStatus}>
          <i aria-hidden="true" className={styles.previewStatusDot} />
          SAMPLE QUEUE
        </span>
      </div>

      <div className={styles.previewBody}>
        <aside aria-hidden="true" className={styles.previewRail}>
          <span className={styles.miniMark}>J</span>
          <span className={`${styles.railGlyph} ${styles.railActive}`}>◫</span>
          <span className={styles.railGlyph}>↗</span>
          <span className={styles.railGlyph}>⌘</span>
          <span className={styles.railGlyph}>⚙</span>
        </aside>

        <div className={styles.previewMain}>
          <div className={styles.previewHeading}>
            <div>
              <p className={styles.previewKicker}>WORKSPACE / JOBS</p>
              <h2 className={styles.previewTitle}>Queue overview</h2>
            </div>
            <span className={styles.sampleOrg}>Sample workspace</span>
          </div>

          <div className={styles.previewStats}>
            <div className={styles.previewStat}>
              <span className={styles.previewStatLabel}>Queued</span>
              <strong className={styles.previewStatValue}>04</strong>
              <span className={styles.previewStatNote}>Ready for a worker</span>
            </div>
            <div className={styles.previewStat}>
              <span className={styles.previewStatLabel}>Running</span>
              <strong className={styles.previewStatValue}>01</strong>
              <span className={styles.previewStatNote}>Renewable lease</span>
            </div>
            <div className={styles.previewStat}>
              <span className={styles.previewStatLabel}>Workers</span>
              <strong className={styles.previewStatValue}>02</strong>
              <span className={styles.previewStatNote}>Connected locally</span>
            </div>
          </div>

          <div className={styles.jobPanel}>
            <div className={styles.jobPanelHeader}>
              <strong>Recent jobs</strong>
              <span>Sample data</span>
            </div>
            <ul className={styles.jobList}>
              {sampleJobs.map((job) => (
                <li className={styles.jobRow} key={job.title}>
                  <div className={styles.jobMain}>
                    <span className={styles.jobName}>{job.title}</span>
                    <span className={styles.jobHandler}>{job.handler}</span>
                  </div>
                  <span className={`${styles.jobState} ${job.stateClass}`}>
                    <i aria-hidden="true" />
                    {job.state}
                  </span>
                  <span className={styles.jobWorker}>{job.worker}</span>
                  <span className={styles.jobTime}>{job.time}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className={styles.previewBottom}>
            <span className={styles.previewEventDot} aria-hidden="true" />
            <span className={styles.previewEvent}>Worker heartbeat renewed</span>
            <span className={styles.previewEventTime}>just now</span>
          </div>
        </div>
      </div>
    </section>
  );
}
