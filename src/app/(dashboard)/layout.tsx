import { DashboardFrame } from "@/components/dashboard/shell";

export default function AppDashboardLayout({ children }: { children: React.ReactNode }) {
  return <DashboardFrame>{children}</DashboardFrame>;
}
