import type { Metadata } from "next";
import { ThemeProvider } from "panel-frame-ui";
import { VisitoringTracker } from "@/components/dashboard/visitoring-tracker";
import "./globals.css";

export const metadata: Metadata = {
  applicationName: "Jobatarium",
  title: { default: "Jobatarium — local job queue", template: "%s — Jobatarium" },
  description: "Submit work to local workers and track every run.",
};

const themePersistence = { type: "cookie" as const, name: "jobatarium_theme", maxAge: 31_536_000 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider initialTheme="system" persistence={themePersistence} systemMode="resolved">
          {children}
          <VisitoringTracker />
        </ThemeProvider>
      </body>
    </html>
  );
}
