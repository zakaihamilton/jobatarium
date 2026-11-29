"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/overview", label: "Overview", icon: "◫" },
  { href: "/jobs", label: "Jobs", icon: "↗" },
  { href: "/workers", label: "Workers", icon: "⌘" },
  { href: "/settings", label: "Settings", icon: "⚙" },
];

export function Navigation() {
  const pathname = usePathname();
  return (
    <nav className="nav-groups" aria-label="Workspace">
      <div className="pf-sidebar-group">
        <div className="pf-sidebar-group-label">Workspace</div>
        {links.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className="pf-sidebar-link"
              aria-current={active ? "page" : undefined}
            >
              <span className="nav-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
      <div className="pf-sidebar-group nav-footer-link">
        <div className="pf-sidebar-group-label">Developer</div>
        <a className="pf-sidebar-link" href="/docs">
          <span className="nav-icon" aria-hidden="true">
            ⌁
          </span>
          <span>API guide</span>
        </a>
      </div>
    </nav>
  );
}
