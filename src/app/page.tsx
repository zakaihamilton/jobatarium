import type { Metadata } from "next";
import Link from "next/link";
import { ThemeControl } from "panel-frame-ui";
import { JobQueuePreview } from "@/components/welcome/job-queue-preview";
import styles from "./welcome.module.css";

export const metadata: Metadata = {
  title: "Local job queue",
  description:
    "Send work to a durable queue, run allowlisted handlers on your own machine, and follow every job from request to result.",
};

const steps = [
  {
    number: "01",
    icon: "↗",
    title: "Submit a job",
    description:
      "Create work in the dashboard or send it through the API. Choose a registered handler and include the inputs it needs.",
  },
  {
    number: "02",
    icon: "⌘",
    title: "A local worker claims it",
    description:
      "A compatible worker on your machine takes a renewable lease, downloads any inputs, and runs its locally configured handler.",
  },
  {
    number: "03",
    icon: "✓",
    title: "Follow the result",
    description:
      "Progress, attempts, completion, failures, and output artifacts appear alongside the job in one traceable history.",
  },
] as const;

const features = [
  {
    icon: "↻",
    title: "A durable queue",
    description:
      "Jobs keep their state and attempt history. Expired leases can be retried with backoff, and exhausted jobs remain visible.",
  },
  {
    icon: "⌘",
    title: "Execution stays local",
    description:
      "Your worker runs configured handlers on your machine, including local Ollama models and selected MCP tools.",
  },
  {
    icon: "≋",
    title: "Every run has a story",
    description:
      "See the current state, worker, attempt count, events, result, and attached files without losing the context of a run.",
  },
  {
    icon: "⇧",
    title: "Private artifact handoff",
    description:
      "Upload job inputs and outputs directly to private object storage using short-lived signed URLs.",
  },
] as const;

const questions = [
  {
    question: "Does Jobatarium run my tools in the cloud?",
    answer:
      "No. The dashboard coordinates the queue. A worker that you install and configure on your own machine runs the selected local handler.",
  },
  {
    question: "Can a job submit an arbitrary shell command?",
    answer:
      "No. A job names a handler that the worker has already allowlisted. The job payload provides arguments, not a command, executable, or remote endpoint.",
  },
  {
    question: "How do I connect a worker?",
    answer:
      "Sign in through your invited Perminister account, register a worker in the dashboard, save its one-time configuration on the machine that will run jobs, and start the worker process.",
  },
] as const;

function Arrow({ down = false }: { down?: boolean }) {
  return (
    <span aria-hidden="true" className={styles.arrow}>
      {down ? "↓" : "↗"}
    </span>
  );
}

export default function WelcomePage() {
  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <Link aria-label="Jobatarium home" className={styles.brand} href="/">
            <span aria-hidden="true" className={styles.brandMark}>
              J
            </span>
            <span>Jobatarium</span>
          </Link>

          <nav aria-label="Welcome navigation" className={styles.nav}>
            <a href="#how-it-works">How it works</a>
            <a href="#capabilities">Capabilities</a>
            <a href="#guardrails">Local-first</a>
            <a href="#api">API example</a>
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
            <p className={styles.eyebrow}>
              <span aria-hidden="true" className={styles.accentDot} />
              LOCAL JOB ORCHESTRATION
            </p>
            <h1 className={styles.heroTitle} id="hero-title">
              Queue the work.
              <span className={styles.headlineAccent}>Keep execution local.</span>
            </h1>
            <p className={styles.heroDescription}>
              Jobatarium gives your local tools and models a durable queue, a clear run history,
              and one dashboard for every job from request to result.
            </p>
            <div className={styles.heroActions}>
              <Link className={styles.primaryAction} href="/overview">
                Open dashboard <Arrow />
              </Link>
              <a className={styles.secondaryAction} href="#how-it-works">
                See how it works <Arrow down />
              </a>
            </div>
            <ul className={styles.heroFacts}>
              <li>
                <span aria-hidden="true" className={styles.factDot} />
                Workers run on your machine
              </li>
              <li>
                <span aria-hidden="true" className={styles.factDot} />
                Durable leases and retries
              </li>
              <li>
                <span aria-hidden="true" className={styles.factDot} />
                Invite-only access
              </li>
            </ul>
          </div>

          <div className={styles.previewColumn}>
            <JobQueuePreview />
            <p className={styles.previewNote}>
              Illustrative sample data. This preview does not submit or run jobs.
            </p>
          </div>
        </section>

        <section aria-labelledby="workflow-title" className={styles.workflow} id="how-it-works">
          <div className={styles.sectionIntro}>
            <p className={styles.sectionEyebrow}>THE JOB LIFECYCLE · 01—03</p>
            <h2 className={styles.sectionTitle} id="workflow-title">
              From the first request to a result you can trace.
            </h2>
            <p className={styles.sectionDescription}>
              One clear path connects the API, your local worker, and the people following the
              work.
            </p>
          </div>

          <ol className={styles.steps}>
            {steps.map((step) => (
              <li className={styles.stepCard} key={step.number}>
                <div className={styles.stepTop}>
                  <span className={styles.stepNumber}>{step.number}</span>
                  <span aria-hidden="true" className={styles.stepIcon}>
                    {step.icon}
                  </span>
                </div>
                <h3 className={styles.stepTitle}>{step.title}</h3>
                <p className={styles.stepDescription}>{step.description}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="capabilities-title" className={styles.features} id="capabilities">
          <div className={styles.featureHeading}>
            <div>
              <p className={styles.sectionEyebrow}>A WORKSPACE FOR LOCAL WORK</p>
              <h2 className={styles.sectionTitle} id="capabilities-title">
                Helpful visibility, with the controls close by.
              </h2>
            </div>
            <p className={styles.sectionDescription}>
              Keep the queue dependable and the execution boundary easy to understand.
            </p>
          </div>

          <div className={styles.featureGrid}>
            {features.map((feature) => (
              <article className={styles.featureCard} key={feature.title}>
                <span aria-hidden="true" className={styles.featureIcon}>
                  {feature.icon}
                </span>
                <h3 className={styles.featureTitle}>{feature.title}</h3>
                <p className={styles.featureText}>{feature.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="api-title" className={styles.apiSection} id="api">
          <div className={styles.apiCopy}>
            <p className={styles.sectionEyebrow}>DASHBOARD OR API</p>
            <h2 className={styles.sectionTitle} id="api-title">
              Put a job in the queue from anywhere.
            </h2>
            <p className={styles.sectionDescription}>
              Submit from the dashboard or make an organization-scoped API request. Idempotency
              keys help make repeated submissions safe to retry.
            </p>
            <Link className={styles.secondaryAction} href="/login">
              Sign in to open the API guide <Arrow />
            </Link>
          </div>

          <div className={styles.apiPanel}>
            <div className={styles.codeHead}>
              <span className={styles.codeWindowDots} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span>job request</span>
              <span className={styles.codeLanguage}>HTTP</span>
            </div>
            <pre className={styles.codeWindow}>
              <code>
                <span className={styles.codeLine}>
                  <span className={styles.codeMethod}>POST</span> /api/jobs
                </span>
                <span className={styles.codeLine}>
                  <span className={styles.codeHeader}>Authorization:</span> Bearer $JOBATARIUM_API_KEY
                </span>
                <span className={styles.codeLine}>
                  <span className={styles.codeHeader}>Idempotency-Key:</span> report-2026-11-28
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
            <p className={styles.apiFootnote}>
              Authenticated sessions and Perminister service keys are supported.
            </p>
          </div>
        </section>

        <section aria-labelledby="guardrails-title" className={styles.safetyBand} id="guardrails">
          <div className={styles.safetyCopy}>
            <p className={styles.sectionEyebrow}>LOCAL-FIRST BY DESIGN</p>
            <h2 className={styles.sectionTitle} id="guardrails-title">
              Your worker decides what a job is allowed to do.
            </h2>
            <p className={styles.sectionDescription}>
              Jobatarium routes handler names and inputs. The worker configuration holds the
              executable, model, tool, and endpoint allowlists.
            </p>
          </div>
          <ul className={styles.safetyList}>
            <li className={styles.safetyItem}>
              <span aria-hidden="true" className={styles.safetyItemIcon}>
                ✓
              </span>
              <span>
                <strong>No shell commands in job payloads</strong>
                <small>Only handlers registered on the worker can run.</small>
              </span>
            </li>
            <li className={styles.safetyItem}>
              <span aria-hidden="true" className={styles.safetyItemIcon}>
                ✓
              </span>
              <span>
                <strong>Organization-scoped access</strong>
                <small>Perminister actions and database ownership are checked per request.</small>
              </span>
            </li>
            <li className={styles.safetyItem}>
              <span aria-hidden="true" className={styles.safetyItemIcon}>
                ✓
              </span>
              <span>
                <strong>Worker credentials stay with the worker</strong>
                <small>Each worker receives a narrowly scoped service key.</small>
              </span>
            </li>
          </ul>
        </section>

        <section aria-labelledby="questions-title" className={styles.questions}>
          <div className={styles.sectionIntro}>
            <p className={styles.sectionEyebrow}>A FEW QUICK ANSWERS</p>
            <h2 className={styles.sectionTitle} id="questions-title">
              Before you start.
            </h2>
          </div>
          <div className={styles.questionGrid}>
            {questions.map((item) => (
              <details className={styles.questionCard} key={item.question}>
                <summary className={styles.questionTitle}>{item.question}</summary>
                <p className={styles.questionAnswer}>{item.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section aria-labelledby="closing-title" className={styles.closing}>
          <p className={styles.sectionEyebrow}>READY WHEN YOU ARE</p>
          <h2 className={styles.closingTitle} id="closing-title">
            Give your local work a queue of its own.
          </h2>
          <p className={styles.closingText}>
            Sign in with your invited Perminister account and bring a worker online when it suits
            you.
          </p>
          <div className={styles.closingActions}>
            <Link className={styles.primaryAction} href="/overview">
              Open dashboard <Arrow />
            </Link>
            <Link className={styles.secondaryAction} href="/login">
              Sign in with Perminister <Arrow />
            </Link>
          </div>
        </section>

        <footer className={styles.footer}>
          <Link aria-label="Jobatarium home" className={styles.footerBrand} href="/">
            <span aria-hidden="true" className={styles.brandMark}>
              J
            </span>
            <span>Jobatarium</span>
          </Link>
          <nav aria-label="Footer" className={styles.footerLinks}>
            <a href="#how-it-works">How it works</a>
            <Link href="/login">Sign in</Link>
            <a href="https://github.com/zakaihamilton/jobatarium" rel="noreferrer" target="_blank">
              Source on GitHub
            </a>
          </nav>
          <span className={styles.footerNote}>Local tools. Clear progress.</span>
        </footer>
      </div>
    </main>
  );
}
