import type { Metadata } from "next";
import Link from "next/link";
import { ThemeControl } from "panel-frame-ui";
import { BrandMark } from "@/components/brand-mark";
import { JobQueuePreview } from "@/components/welcome/job-queue-preview";
import styles from "./welcome.module.css";

export const metadata: Metadata = {
  title: "Local job queue",
  description:
    "Submit jobs to a durable queue, run configured handlers on your own machine, and follow each run to its result.",
};

const steps = [
  {
    number: "01",
    title: "Submit the work",
    description:
      "Create a job in the dashboard or call the API with a registered handler and its inputs.",
  },
  {
    number: "02",
    title: "Your worker claims it",
    description:
      "A local worker takes a renewable lease and runs the handler it has been configured to allow.",
  },
  {
    number: "03",
    title: "Review the outcome",
    description:
      "Follow progress, retries, failures, results, and artifacts from the job’s event history.",
  },
] as const;

function Arrow({ down = false }: { down?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={styles.arrow}
      fill="none"
      viewBox="0 0 16 16"
    >
      {down ? (
        <path d="M8 3v10m-4-4 4 4 4-4" />
      ) : (
        <path d="M4 12 12 4M5 4h7v7" />
      )}
    </svg>
  );
}

export default function WelcomePage() {
  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <Link aria-label="Jobatarium home" className={styles.brand} href="/">
            <BrandMark className={styles.brandMark} />
            <span>Jobatarium</span>
          </Link>

          <nav aria-label="Welcome navigation" className={styles.nav}>
            <a href="#how-it-works">Workflow</a>
            <a href="#api">API</a>
            <a href="#local-execution">Local execution</a>
          </nav>

          <div className={styles.headerActions}>
            <ThemeControl label="Theme" />
            <Link className={styles.headerLogin} href="/login">
              Sign in
            </Link>
            <Link className={styles.headerCta} href="/overview">
              Open dashboard <Arrow />
            </Link>
          </div>
        </header>

        <section aria-labelledby="hero-title" className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>For work that runs on your machine</p>
            <h1 className={styles.heroTitle} id="hero-title">
              A durable queue for your local tools and models.
            </h1>
            <p className={styles.heroDescription}>
              Submit jobs from a dashboard or API. Your own worker runs approved handlers and
              sends every result back with a traceable history.
            </p>
            <div className={styles.heroActions}>
              <Link className={styles.primaryAction} href="/overview">
                Open dashboard <Arrow />
              </Link>
              <a className={styles.secondaryAction} href="#how-it-works">
                See the workflow <Arrow down />
              </a>
            </div>
            <ul className={styles.heroFacts}>
              <li>Runs on your machine</li>
              <li>Leases and retries</li>
              <li>Invite-only access</li>
            </ul>
          </div>

          <div className={styles.previewColumn}>
            <JobQueuePreview />
            <p className={styles.previewNote}>Illustrative sample jobs, not live data.</p>
          </div>
        </section>

        <section aria-labelledby="workflow-title" className={styles.workflow} id="how-it-works">
          <div className={styles.sectionIntro}>
            <p className={styles.sectionEyebrow}>The job lifecycle</p>
            <h2 className={styles.sectionTitle} id="workflow-title">
              From request to result, with the worker in control.
            </h2>
          </div>

          <ol className={styles.steps}>
            {steps.map((step) => (
              <li className={styles.stepCard} key={step.number}>
                <span className={styles.stepNumber}>{step.number}</span>
                <h3 className={styles.stepTitle}>{step.title}</h3>
                <p className={styles.stepDescription}>{step.description}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-label="API and local execution" className={styles.platformSection}>
          <div className={styles.apiBlock} id="api">
            <p className={styles.sectionEyebrow}>Submit through the API</p>
            <h2 className={styles.sectionTitle}>Put a job in the queue.</h2>
            <p className={styles.sectionDescription}>
              Use an organization-scoped request and an idempotency key to safely retry a
              submission.
            </p>
            <div className={styles.apiPanel}>
              <div className={styles.codeHead}>
                <span>POST /api/jobs</span>
                <span className={styles.codeLanguage}>HTTP</span>
              </div>
              <pre className={styles.codeWindow}>
                <code>
                  <span className={styles.codeLine}>
                    <span className={styles.codeHeader}>Authorization:</span> Bearer
                    $JOBATARIUM_API_KEY
                  </span>
                  <span className={styles.codeLine}>
                    <span className={styles.codeHeader}>Idempotency-Key:</span> release-summary-01
                  </span>
                  <span className={styles.codeLine} aria-hidden="true">
                    &nbsp;
                  </span>
                  <span className={styles.codeLine}>{"{"}</span>
                  <span className={styles.codeLine}>
                    &nbsp;&nbsp;<span className={styles.codeKeyword}>"organizationId"</span>:{" "}
                    <span className={styles.codeValue}>"&lt;organization-uuid&gt;"</span>,
                  </span>
                  <span className={styles.codeLine}>
                    &nbsp;&nbsp;<span className={styles.codeKeyword}>"handler"</span>:{" "}
                    <span className={styles.codeValue}>"demo.echo"</span>,
                  </span>
                  <span className={styles.codeLine}>
                    &nbsp;&nbsp;<span className={styles.codeKeyword}>"payload"</span>:{" "}
                    {"{"} <span className={styles.codeKeyword}>"message"</span>:{" "}
                    <span className={styles.codeValue}>"hello from my machine"</span> {"}"}
                  </span>
                  <span className={styles.codeLine}>{"}"}</span>
                </code>
              </pre>
            </div>
          </div>

          <div className={styles.executionBlock} id="local-execution">
            <p className={styles.sectionEyebrow}>Execution stays local</p>
            <h2 className={styles.sectionTitle}>The worker sets the boundary.</h2>
            <p className={styles.sectionDescription}>
              Jobatarium routes handler names and inputs. Your worker configuration controls the
              executable, model, tool, and endpoint allowlists.
            </p>
            <ul className={styles.executionList}>
              <li>
                <strong>Named handlers only</strong>
                <span>Job payloads cannot provide shell commands or remote endpoints.</span>
              </li>
              <li>
                <strong>Organization-scoped access</strong>
                <span>Perminister actions and job ownership are checked per request.</span>
              </li>
              <li>
                <strong>Worker keys stay with the worker</strong>
                <span>Each machine uses its own scoped service key.</span>
              </li>
            </ul>
          </div>
        </section>

        <section aria-labelledby="closing-title" className={styles.closing}>
          <div>
            <h2 className={styles.closingTitle} id="closing-title">
              Ready to route a job?
            </h2>
            <p className={styles.closingText}>
              Sign in with your invited Perminister account to open your workspace.
            </p>
          </div>
          <Link className={styles.primaryAction} href="/login">
            Sign in <Arrow />
          </Link>
        </section>

        <footer className={styles.footer}>
          <Link aria-label="Jobatarium home" className={styles.footerBrand} href="/">
            <BrandMark className={styles.footerBrandMark} />
            <span>Jobatarium</span>
          </Link>
          <nav aria-label="Footer" className={styles.footerLinks}>
            <a href="#how-it-works">Workflow</a>
            <a href="#api">API</a>
            <a href="https://github.com/zakaihamilton/jobatarium" rel="noreferrer" target="_blank">
              GitHub
            </a>
          </nav>
          <span className={styles.footerNote}>Local tools. Clear progress.</span>
        </footer>
      </div>
    </main>
  );
}
