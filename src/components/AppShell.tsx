"use client";

import { RealtimeProvider, useLiveRefresh } from "@/components/RealtimeProvider";
import { ChatCallProvider } from "./ChatCalls";
import { LiveNotifications } from "@/components/LiveNotifications";
import { AiAssistant } from "@/components/AiAssistant";
import { detachDevicePush, SyncDevicePush } from "@/components/PushNotifications";

import { hasUserPermission } from "@/lib/rbac";

import { DataStatusProvider } from "@/components/RecordDataStatus";
import { canManageServiceCatalog } from "@/lib/service-catalog";
import { MobileBottomNav } from "@/components/MobileBottomNav";
import { ParallaxBackground } from "@/components/ParallaxBackground";
import { SpotlightContainers } from "@/components/SpotlightContainers";
import { BrandLogo } from "@/components/BrandLogo";
import { useTheme } from "@/components/ThemeProvider";
import { LogoLoader } from "@/components/LogoLoader";
import { useState, createContext, useContext, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarDays,
  ChevronDown,
  StickyNote,
  MessagesSquare,
  Megaphone,
  MapPinned,
  LayoutDashboard,
  Building2,
  Users,
  Sparkles,
  Kanban,
  BriefcaseBusiness,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  CheckSquare,
  BellRing,
  FileSpreadsheet,
  FileText,
  BarChart3,
  ClipboardCheck,
  Bot,
  PlugZap,
  UserRound,
  Settings,
  CreditCard,
  Factory,
  Wallet,
  ArrowLeftRight,
  Tags,
  Target,
  Repeat,
  PieChart,
} from "lucide-react";
import type { Department, OrgRole, UserRole } from "@prisma/client";
import { isLeadership, ORG_LABELS } from "@/lib/organization";
import { isRouteEnabledForOrg } from "@/lib/business-categories";
import { ROLE_LABELS } from "@/lib/rbac";
import { cn } from "@/lib/utils";
import {
  SidebarQuickActionLink,
  MainQuickFlowPipeline,
} from "@/components/SidebarQuickFlow";

import { CompanyWorkspace } from "@/components/CompanyWorkspace";

export interface AuthUser {
  organizationId?: string; roleTitle?: string | null; departmentName?: string | null; isOwner?: boolean; manageTeam?: boolean; permissions?: string[];
  id: string;
  name: string;
  email: string;
  role: UserRole;
  orgRole?: OrgRole | null;
  department?: Department | null;
  reportsToId?: string | null;
  organization?: {
    id: string;
    name: string;
    businessCategory: string;
    customBusinessCategory: string;
    enabledFeatures?: string[];
    featuresConfigured?: boolean;
    onboardingCompleted: boolean;
  } | null;
}

const AuthContext = createContext<{
  user: AuthUser | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
}>({
  user: null,
  loading: true,
  refreshUser: async () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/daily-logs", label: "Daily Logs", icon: FileText },
  { href: "/attendance", label: "Attendance", icon: ClipboardCheck },
  { href: "/tasks", label: "Staff Tasks", icon: CheckSquare },
  { href: "/follow-ups", label: "Follow-ups", icon: CheckSquare },
  { href: "/leads", label: "Leads", icon: Sparkles },
  { href: "/enquiries", label: "Enquiry Pipeline", icon: Kanban },
  { href: "/companies", label: "Companies", icon: Building2 },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/clients", label: "Clients", icon: BriefcaseBusiness },
  { href: "/bulk-import", label: "Bulk Data Import", icon: FileSpreadsheet },
  { href: "/group-chat", label: "OITS Chat", icon: MessagesSquare },
  { href: "/whatsapp", label: "WhatsApp Inbox", icon: MessagesSquare },
  { href: "/reminders", label: "Reminders", icon: BellRing },
  { href: "/data", label: "Data", icon: FileText },
  { href: "/campaigns", label: "Campaigns", icon: Megaphone },
  { href: "/import", label: "Excel Import", icon: FileSpreadsheet },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/notes", label: "My Notes", icon: StickyNote },
  { href: "/handoffs", label: "Delivery Handoffs", icon: ClipboardCheck },
  { href: "/production", label: "Production", icon: Factory },
  { href: "/finance", label: "Finance Dashboard", icon: Wallet },
  { href: "/finance/transactions", label: "Transactions", icon: ArrowLeftRight },
  { href: "/finance/categories", label: "Categories", icon: Tags },
  { href: "/finance/goals", label: "Goals", icon: Target },
  { href: "/finance/subscriptions", label: "Subscriptions", icon: Repeat },
  { href: "/finance/analytics", label: "Analytics", icon: PieChart },
  { href: "/integrations", label: "Integrations", icon: PlugZap },
  { href: "/profile", label: "My Profile", icon: UserRound },
];

const SIDEBAR_GROUPS = [
  { title: "My Workspace", icon: UserRound, routes: [
    "/attendance", "/tasks", "/daily-logs", "/group-chat", "/whatsapp", "/notes", "/handoffs", "/production", "/profile",
  ] },
  { title: "Sales Management", icon: BriefcaseBusiness, routes: [
    "/data", "/companies", "/leads", "/enquiries", "/clients",
  ] },
  { title: "Activities", icon: CalendarDays, routes: [
    "/follow-ups", "/campaigns", "/reminders", "/today-calendar",
  ] },
  { title: "Finance", icon: Wallet, routes: [
    "/finance", "/finance/transactions", "/finance/categories", "/finance/goals", "/finance/subscriptions", "/finance/analytics",
  ] },
  { title: "Control Center", icon: Settings, routes: [
    "/oculix", "/reports", "/team", "/services", "/integrations", "/subscription", "/settings",
  ] },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { setPreferenceUser } = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    setPreferenceUser(user?.id ?? null);
    return () => setPreferenceUser(null);
  }, [user?.id, setPreferenceUser]);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.user) {
        throw new Error(data?.error || "Unable to load your account. Please try again shortly.");
      }
      setUser(data.user);
      setAuthError(null);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Unable to load your account.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => { if (active) return refreshUser(); });
    return () => { active = false; };
  }, [refreshUser]);

  useEffect(() => {
    if (user?.organization && !user.organization.onboardingCompleted && user.isOwner && pathname !== "/onboarding") {
      router.replace("/onboarding");
    }
  }, [user, pathname, router]);

  useLiveRefresh(["team"], () => refreshUser());

  const handleLogout = async () => {
    try { await detachDevicePush(); } catch {
      window.alert("Unable to disconnect device notifications. Please check your connection and try signing out again.");
      return;
    }
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  };

  const navItems = [
    ...NAV_ITEMS,
    ...(canManageServiceCatalog(user) ? [{ href: "/services", label: "Categories & Services", icon: FileText }] : []),
    // { href: "/sheet-categories", label: "My Sheets", icon: FileSpreadsheet },
    { href: "/team", label: "Team & Roles", icon: ShieldCheck },
    ...(user && isLeadership(user)
      ? [{ href: "/subscription", label: "Subscription", icon: CreditCard }]
      : []),
    ...(user && hasUserPermission(user, "clients:read") ? [{ href: "/client-map", label: "Client Map", icon: MapPinned }] : []),
    ...(user?.role === "FOUNDER_ADMIN"
      ? [
          { href: "/oculix", label: "Oculix AI", icon: Bot },
        ]
      : []),
    { href: "/settings", label: "Settings", icon: Settings },
  ];

  const sidebarItems = new Map(
    navItems
      .filter(item => isRouteEnabledForOrg(item.href, user?.organization))
      .map(item => [item.href, item]),
  );
  sidebarItems.set("/today-calendar", { href: "/today-calendar", label: "Calendar", icon: CalendarDays });
  const groups = SIDEBAR_GROUPS.map(group => ({
    ...group,
    items: group.routes.flatMap(route => {
      const item = sidebarItems.get(route);
      return item ? [item] : [];
    }),
  })).filter(group => group.items.length > 0);
  const isActive = (href: string) => pathname === href || (href !== "/" && href !== "/finance" && pathname.startsWith(href + "/"));
  const renderLink = (item: typeof navItems[number]) => {
    const Icon = item.icon;
    const active = isActive(item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        onClick={() => setMobileOpen(false)}
        className={cn(
          "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition",
          active
            ? "bg-indigo-600 text-white shadow-sm"
            : "text-slate-300 hover:bg-slate-800 hover:text-white"
        )}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span>{item.label}</span>
      </Link>
    );
  };

  const SidebarContent = (
    <div className="crm-sidebar flex h-full flex-col bg-slate-900 text-slate-100">
      <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 py-4">
        <Link href="/" className="flex items-center gap-2.5">
          <BrandLogo />
          <div>
            <div className="text-sm font-bold tracking-tight text-white">OITS CRM</div>
            <div className="text-[11px] text-slate-400">Sales & Client Ops</div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <CompanyWorkspace compact />
      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-3">
        <SidebarQuickActionLink onNavigate={() => setMobileOpen(false)} />
        {renderLink(NAV_ITEMS[0])}
        {groups.map(({ title, icon: Icon, items }) => {
          if (!items.length) return null;
          const active = items.some(item => isActive(item.href));
          return (
            <details key={title + pathname} open={active} className="group">
              <summary className={cn(
                "flex cursor-pointer list-none items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold hover:bg-slate-800 [&::-webkit-details-marker]:hidden",
                active ? "bg-slate-800 text-white" : "text-slate-300"
              )}>
                <Icon size={16} />
                {title}
                <ChevronDown size={15} className="ml-auto transition-transform group-open:rotate-180" />
              </summary>
              <div className="my-1 ml-5 space-y-1 border-l border-slate-700 pl-1">
                {items.map(renderLink)}
              </div>
            </details>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-slate-800 p-4">
        {user ? (
          <div className="space-y-3">
            <Link href="/profile" onClick={() => setMobileOpen(false)} className="block rounded-xl bg-slate-800/80 px-3 py-2.5 transition hover:bg-slate-700" aria-label="Open my profile">
              <div className="truncate text-sm font-semibold text-white">{user.name}</div>
              <div className="truncate text-xs text-slate-400">{user.email}</div>
              <div className="mt-1.5 inline-flex items-center rounded-md bg-indigo-500/20 px-2 py-0.5 text-[11px] font-medium text-indigo-300">
                {(user.roleTitle || (user.orgRole ? ORG_LABELS[user.orgRole] : ROLE_LABELS[user.role]))}
              </div>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>
        ) : (
          <div className="h-20 animate-pulse rounded-xl bg-slate-800" />
        )}
      </div>
    </div>
  );

  if (loading || (!user && !authError)) {
    return <LogoLoader fullScreen label="Loading your account…" />;
  }

  return (
    <AuthContext.Provider value={{ user, loading, refreshUser }}>
      <RealtimeProvider key={user?.id || "anonymous"} userId={user?.id}>
      <ChatCallProvider>
      <div className="relative isolate flex min-h-screen w-full overflow-x-clip bg-slate-50">
        <ParallaxBackground />
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 lg:sticky lg:top-0 lg:block lg:h-dvh lg:self-start">
          {SidebarContent}
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-900/60"
              onClick={() => setMobileOpen(false)}
            />
            <aside className="relative z-10 h-full w-64 max-w-[80vw]">{SidebarContent}</aside>
          </div>
        )}

        {/* Main Content */}
        <div className="flex min-w-0 flex-1 flex-col">
          <SyncDevicePush userId={user?.id} />
          <div className="sticky top-0 z-30">
            <header className="relative z-10 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-xs lg:justify-end lg:px-8">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <Link href="/" className="flex items-center gap-2 text-sm font-bold text-slate-900 lg:hidden"><BrandLogo size={32} />OITS CRM</Link>
              <div className="flex items-center gap-3">
                <span className="hidden text-xs font-medium text-slate-500 sm:block">
                  {user ? (user.roleTitle || (user.orgRole ? ORG_LABELS[user.orgRole] : ROLE_LABELS[user.role])) : ""}
                </span>
                <Link
                  href="/settings"
                  aria-label="Open settings"
                  title="Settings"
                  aria-current={pathname === "/settings" ? "page" : undefined}
                  className={cn(
                    "inline-flex h-10 w-10 items-center justify-center rounded-xl border transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500",
                    pathname === "/settings"
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                  )}
                >
                  <Settings className="h-5 w-5" aria-hidden="true" />
                </Link>
              </div>
              <LiveNotifications />
            </header>

            <MainQuickFlowPipeline />
          </div>

          <SpotlightContainers className="min-w-0 flex-1 p-4 pb-[calc(112px+env(safe-area-inset-bottom,0px))] sm:p-6 sm:pb-[calc(112px+env(safe-area-inset-bottom,0px))] lg:p-8 lg:pb-8">
            {authError ? (
              <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                {authError}
                <button type="button" onClick={() => { void refreshUser(); }} className="ml-3 font-semibold underline">
                  Retry
                </button>
              </div>
            ) : null}
            <DataStatusProvider key={user?.id || "anonymous"}>{children}</DataStatusProvider>
          </SpotlightContainers>

          <MobileBottomNav groups={groups} onLogout={handleLogout} />
          {user && <AiAssistant key={user.id} />}
        </div>
      </div>
      </ChatCallProvider>
      </RealtimeProvider>
    </AuthContext.Provider>
  );
}
