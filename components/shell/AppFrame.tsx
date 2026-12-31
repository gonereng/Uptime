"use client";

import {
  Activity, BarChart3, BellRing, CalendarClock, CreditCard, KeyRound, LayoutDashboard, Menu, PhoneCall,
  Radio, ScrollText, Settings, ShieldCheck, Siren, Users, X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { TKey } from "@/lib/i18n";
import { useT } from "../I18nProvider";

export type NavFlags = { admin: boolean; billing: boolean; openIncidents: number };

type Item = { href: string; key: TKey; icon: typeof Activity; exact?: boolean; show?: (f: NavFlags) => boolean; badge?: (f: NavFlags) => number };

const GROUPS: { label: TKey; items: Item[] }[] = [
  {
    label: "shell.groupMonitoring",
    items: [
      { href: "/dashboard", key: "nav.overview", icon: LayoutDashboard, exact: true },
      { href: "/dashboard/monitors", key: "nav.monitors", icon: Activity, badge: (f) => f.openIncidents },
      { href: "/dashboard/incidents", key: "nav.incidents", icon: Siren },
      { href: "/dashboard/maintenance", key: "nav.maintenance", icon: CalendarClock },
      { href: "/dashboard/reports", key: "nav.reports", icon: BarChart3 },
    ],
  },
  {
    label: "shell.groupResponse",
    items: [
      { href: "/dashboard/oncall", key: "nav.oncall", icon: PhoneCall },
      { href: "/dashboard/channels", key: "nav.channels", icon: BellRing },
      { href: "/dashboard/status-pages", key: "nav.statusPages", icon: Radio },
    ],
  },
  {
    label: "shell.groupOrganization",
    items: [
      { href: "/dashboard/team", key: "nav.team", icon: Users },
      { href: "/dashboard/api", key: "nav.api", icon: KeyRound, show: (f) => f.admin },
      { href: "/dashboard/audit", key: "nav.audit", icon: ScrollText, show: (f) => f.admin },
      { href: "/dashboard/billing", key: "nav.billing", icon: CreditCard, show: (f) => f.admin && f.billing },
      { href: "/dashboard/settings", key: "nav.settings", icon: Settings },
    ],
  },
];

function isActive(path: string, item: Item) {
  if (item.exact) return path === item.href;
  if (item.href === "/dashboard/monitors") return path.startsWith("/dashboard/monitors");
  return path === item.href || path.startsWith(item.href + "/");
}

/** Title of the current page for the top bar, from the same navigation list. */
function currentKey(path: string): TKey {
  for (const g of GROUPS) for (const i of g.items) if (isActive(path, i)) return i.key;
  return "nav.overview";
}

export function AppFrame({
  appName, flags, orgSwitcher, topRight, banners, footer, children,
}: {
  appName: string;
  flags: NavFlags;
  orgSwitcher: React.ReactNode;
  topRight: React.ReactNode;
  banners: React.ReactNode;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  const { t } = useT();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);

  return (
    <div className={`app${open ? " nav-open" : ""}`}>
      <aside className="sidebar" aria-label={t("shell.navigation")}>
        <Link href="/dashboard" className="sidebar-brand">
          <span className="logo-mark"><Activity size={18} strokeWidth={2.4} aria-hidden /></span>
          <span>
            <strong>{appName}</strong>
            <small>{t("shell.tagline")}</small>
          </span>
          <button type="button" className="icon-btn menu-toggle" style={{ marginLeft: "auto" }} onClick={(e) => { e.preventDefault(); setOpen(false); }} aria-label={t("shell.closeMenu")}>
            <X size={18} />
          </button>
        </Link>
        <div className="sidebar-org">{orgSwitcher}</div>
        <nav>
          {GROUPS.map((g) => {
            const items = g.items.filter((i) => !i.show || i.show(flags));
            return (
              <div key={g.label}>
                <div className="nav-label">{t(g.label)}</div>
                {items.map((i) => {
                  const Icon = i.icon;
                  const n = i.badge?.(flags) ?? 0;
                  return (
                    <Link key={i.href} href={i.href} className={`nav-link${isActive(path, i) ? " active" : ""}`}>
                      <Icon size={17} strokeWidth={1.9} aria-hidden />
                      {t(i.key)}
                      {n > 0 && <span className="pill red">{n}</span>}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <div className="region">
            <ShieldCheck size={20} color="var(--success)" aria-hidden />
            <span>
              <strong>{t("shell.regionTitle")}</strong>
              {t("shell.regionText")}
            </span>
          </div>
        </div>
      </aside>
      <div className="sidebar-backdrop" onClick={() => setOpen(false)} aria-hidden />
      <div className="main">
        <header className="topbar">
          <button type="button" className="icon-btn menu-toggle" onClick={() => setOpen(true)} aria-label={t("shell.openMenu")}>
            <Menu size={19} />
          </button>
          <div className="crumbs">
            <span className="hide-sm">{appName}</span>
            <span className="hide-sm" aria-hidden>›</span>
            <strong>{t(currentKey(path))}</strong>
          </div>
          <span className="spacer" />
          {topRight}
        </header>
        {banners}
        <main className="content">{children}</main>
        {footer}
      </div>
    </div>
  );
}
