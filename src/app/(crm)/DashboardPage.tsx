"use client";

import { useLiveRefresh } from "@/components/RealtimeProvider";

import { DashboardLocationMap } from "@/components/DashboardLocationMap";
import { PageHelp } from "@/components/PageHelp";
import { isLeadership, creatableRoles } from "@/lib/organization";
import { canManageServiceCatalog } from "@/lib/service-catalog";
import { displayBusinessCategory, getBusinessCategoryPreset } from "@/lib/business-categories";
import { SearchBox } from "@/components/SearchBox";
import { matchesSearch } from "@/lib/search";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  Building2,
  Megaphone,
  Users,
  Sparkles,
  Kanban,
  BriefcaseBusiness,
  ArrowRight,
  TrendingUp,
  Award,
  AlertCircle,
  FileCheck2,
  Trophy,
  Inbox,
  CheckSquare,
  FileText,
  BarChart3,
} from "lucide-react";
import { ENQUIRY_STAGES, formatCurrency, formatDateTime } from "@/lib/utils";
import { DashboardCalendar } from "@/components/DashboardCalendar";
import { useAuth } from "@/components/AppShell";

interface DashboardData {
  dailyOps: {
    overdueFollowUpsCount: number;
    todaysFollowUpsCount: number;
    newEnquiriesCount: number;
    proposalsAwaitingReplyCount: number;
    winsThisMonthCount: number;
  };
  stats: {
    companiesCount: number;
    contactsCount: number;
    activeLeadsCount: number;
    clientsCount: number;
    openEnquiriesCount: number;
    openPipelineValue: number;
    wonUnconvertedCount: number;
  };
  stageSummary: Record<string, { count: number; value: number }>;
  recentActivities: Array<{
    id: string;
    type: string;
    summary: string;
    outcome?: string | null;
    occurredAt: string;
    staff: { name: string };
    company?: { id: string; name: string } | null;
    enquiry?: { id: string; title: string } | null;
  }>;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const canAddTeam = !!user && (isLeadership(user) || !!user.manageTeam || (!user.roleTitle && creatableRoles(user).length > 0));
  const [search, setSearch] = useState("");
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [liveRevision, setLiveRevision] = useState(0);
  useLiveRefresh(["tasks", "daily-logs", "follow-ups", "reminders", "data", "leads", "enquiries", "clients", "companies", "contacts", "campaigns", "activities", "receipts", "team"], () => setLiveRevision(value => value + 1));
  useEffect(() => {
    let active = true;
    fetch("/api/dashboard", { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => {
          throw new Error("Unable to load dashboard. Please try again shortly.");
        });
        if (!res.ok) throw new Error(json.error || "Failed to load dashboard.");
        return json;
      })
      .then((json) => {
        if (active) {
          setData(json);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [liveRevision]);

  const dailyOpsCards = data
    ? [
        {
          label: "Today's Follow-ups",
          value: data.dailyOps.todaysFollowUpsCount,
          href: "/follow-ups?view=TODAY",
          icon: CheckSquare,
          color: "bg-violet-50 text-violet-600 border-violet-200",
        },
        {
          label: "Overdue Follow-ups",
          value: data.dailyOps.overdueFollowUpsCount,
          href: "/follow-ups?view=MISSED",
          icon: AlertCircle,
          color:
            data.dailyOps.overdueFollowUpsCount > 0
              ? "bg-rose-50 text-rose-600 border-rose-200"
              : "bg-slate-50 text-slate-600 border-slate-200",
        },
        {
          label: "New Enquiries",
          value: data.dailyOps.newEnquiriesCount,
          href: "/enquiries?stage=NEW",
          icon: Inbox,
          color: "bg-sky-50 text-sky-600 border-sky-200",
        },
        {
          label: "Proposals Awaiting Reply",
          value: data.dailyOps.proposalsAwaitingReplyCount,
          href: "/enquiries?stage=PROPOSAL_SENT",
          icon: FileCheck2,
          color: "bg-amber-50 text-amber-600 border-amber-200",
        },
        {
          label: "Wins This Month",
          value: data.dailyOps.winsThisMonthCount,
          href: "/enquiries?stage=WON",
          icon: Trophy,
          color: "bg-emerald-50 text-emerald-600 border-emerald-200",
        },
      ]
    : [];

  const kpis = data
    ? [
        {
          label: "Active Leads",
          value: data.stats.activeLeadsCount,
          href: "/leads",
          icon: Sparkles,
          color: "bg-amber-50 text-amber-600",
        },
        {
          label: "Open Enquiries",
          value: data.stats.openEnquiriesCount,
          href: "/enquiries",
          icon: Kanban,
          color: "bg-indigo-50 text-indigo-600",
        },
        {
          label: "Companies",
          value: data.stats.companiesCount,
          href: "/companies",
          icon: Building2,
          color: "bg-sky-50 text-sky-600",
        },
        {
          label: "Converted Clients",
          value: data.stats.clientsCount,
          href: "/clients",
          icon: BriefcaseBusiness,
          color: "bg-emerald-50 text-emerald-600",
        },
      ]
    : [];

  const quickActions = [
    ...(canManageServiceCatalog(user) ? [{ name: "Categories & Services", desc: "Manage categories and service options", icon: FileText, color: "bg-violet-600 hover:bg-violet-700 text-white", href: "/services" }] : []),
    {
      name: "Step 1: Data",
      desc: "Save details & send to Campaigns",
      icon: FileText,
      color: "bg-purple-600 hover:bg-purple-700 text-white",
      href: "/data",
    },
    { name: "Step 2: Campaigns", desc: "Plan outreach & send to Leads", icon: Megaphone, color: "bg-orange-600 hover:bg-orange-700 text-white", href: "/campaigns" },
    {
      name: "Step 3: Leads",
      desc: "Qualify & prepare quotations",
      icon: Sparkles,
      color: "bg-indigo-600 hover:bg-indigo-700 text-white",
      href: "/leads",
    },
    {
      name: "Step 4: Enquiry",
      desc: "Move deals across stages",
      icon: Kanban,
      color: "bg-emerald-600 hover:bg-emerald-700 text-white",
      href: "/enquiries",
    },
    { name: "Step 5: Clients", desc: "Convert & onboard clients", icon: Users, color: "bg-teal-600 hover:bg-teal-700 text-white", href: "/clients" },
    {
      name: "Follow-ups",
      desc: "Clear today's & overdue tasks",
      icon: CheckSquare,
      color: "bg-amber-600 hover:bg-amber-700 text-white",
      href: "/follow-ups",
    },
    {
      name: "Reports & Analytics",
      desc: "Conversion & pipeline metrics",
      icon: BarChart3,
      color: "bg-slate-700 hover:bg-slate-800 text-white",
      href: "/reports",
    },
  ];

  const visibleActivities = (data?.recentActivities || []).filter(activity => matchesSearch(search, activity.summary, activity.outcome, activity.type, activity.staff.name, activity.company?.name, activity.enquiry?.title, formatDateTime(activity.occurredAt)));
  const orgCategory = user?.organization?.businessCategory;
  const categoryPreset = getBusinessCategoryPreset(orgCategory);
  const categoryLabel = displayBusinessCategory(orgCategory, user?.organization?.customBusinessCategory);
  return (
    <div className="min-w-0 space-y-6">
      {/* <Link href="/sheet-categories" className="inline-flex items-center gap-2 rounded-lg border bg-white px-4 py-2 text-sm font-semibold text-indigo-700"><FileText size={16} />My Sheets</Link> */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Welcome back{user ? `, ${user.name.split(" ")[0]}` : ""}
          <PageHelp page="dashboard" /></h1>
          <p className="text-sm text-slate-500">
            Overview of leads, sales enquiry pipeline, companies, and client conversions.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/today-calendar" className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90">
            <CalendarDays size={15} /> Today Calendar
          </Link>
          {canAddTeam && <Link href="/team?action=add" className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90"><Users className="h-3.5 w-3.5" />Add Team</Link>}
          <Link
            href="/leads"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            Manage Leads
          </Link>
          <Link
            href="/enquiries"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
          >
            Open Pipeline
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {categoryPreset && (
        <section className="rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/80 via-white to-sky-50/70 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  <Sparkles className="h-3 w-3" />
                  {categoryLabel}
                </span>
                <h2 className="text-base font-bold text-slate-900">{categoryPreset.workspaceTitle}</h2>
              </div>
              <p className="text-xs text-slate-600 sm:text-sm">{categoryPreset.pipelineFocus}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {canManageServiceCatalog(user) && (
                <Link
                  href="/services"
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 transition"
                >
                  View Pre-loaded Services
                </Link>
              )}
              {user?.isOwner && (
                <Link
                  href="/onboarding"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  Change Category
                </Link>
              )}
            </div>
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {categoryPreset.workflowSteps.map((step, index) => (
                <span
                  key={step}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                >
                  <span className="font-bold text-indigo-600">{index + 1}.</span> {step}
                </span>
              ))}
            </div>
            <ul className="space-y-1 text-xs text-slate-600">
              {categoryPreset.starterTips.map((tip) => (
                <li key={tip} className="flex items-start gap-1.5">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-white border border-slate-200" />
          ))}
        </div>
      ) : (
        data && (
          <>
            <div>
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Daily Operations (IST)
                </h2>
                <Link
                  href="/follow-ups"
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  Open Follow-ups →
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                {dailyOpsCards.map((card) => {
                  const Icon = card.icon;
                  return (
                    <Link
                      key={card.label}
                      href={card.href}
                      className="group rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-2xs hover:border-indigo-300 transition"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold leading-snug text-slate-600">
                          {card.label}
                        </span>
                        <div className={`shrink-0 rounded-lg border p-1.5 ${card.color}`}>
                          <Icon className="h-4 w-4" />
                        </div>
                      </div>
                      <div className="mt-2.5 flex items-baseline justify-between">
                        <span className="text-2xl font-bold text-slate-900">{card.value}</span>
                        <span className="text-[11px] font-medium text-indigo-600 opacity-0 group-hover:opacity-100 transition">
                          View →
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {kpis.map((kpi) => {
                const Icon = kpi.icon;
                return (
                  <Link
                    key={kpi.label}
                    href={kpi.href}
                    className="group rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-2xs hover:border-indigo-300 transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {kpi.label}
                      </span>
                      <div className={`shrink-0 rounded-xl p-1.5 sm:p-2 ${kpi.color}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                    </div>
                    <div className="mt-3 text-2xl sm:text-3xl font-bold text-slate-900">{kpi.value}</div>
                  </Link>
                );
              })}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <TrendingUp className="h-4 w-4 text-indigo-600" />
                  Open Pipeline Value
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {formatCurrency(data.stats.openPipelineValue)}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Across {data.stats.openEnquiriesCount} active enquiries (New through Negotiation)
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <Award className="h-4 w-4 text-emerald-600" />
                    Won Enquiries Ready to Convert
                  </div>
                  <Users className="h-4 w-4 text-slate-400" />
                </div>
                <div className="mt-2 flex items-baseline gap-3">
                  <span className="text-2xl font-bold text-slate-900">
                    {data.stats.wonUnconvertedCount}
                  </span>
                  <span className="text-xs text-slate-500">
                    • {data.stats.contactsCount} total contacts
                  </span>
                </div>
                <Link
                  href="/enquiries?stage=WON"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Review Won deals
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>

            <div>
              <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Quick Actions & Operations
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {quickActions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <Link
                      key={action.href}
                      href={action.href}
                      className={`flex items-center justify-between rounded-2xl p-4 text-left shadow-xs transition active:scale-[0.98] ${action.color}`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="rounded-xl bg-white/20 p-2">
                          <Icon className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="text-sm font-bold">{action.name}</div>
                          <div className="mt-0.5 text-xs opacity-80">{action.desc}</div>
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 opacity-80" />
                    </Link>
                  );
                })}
              </div>
            </div>

            <DashboardLocationMap />

            <DashboardCalendar />

            <div className="grid gap-6 lg:grid-cols-5">
              {/* Stage Summary */}
              <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-2">
                <h2 className="text-sm font-semibold text-slate-900">Pipeline by Stage</h2>
                <div className="mt-4 space-y-3">
                  {ENQUIRY_STAGES.map((stage) => {
                    const summary = data.stageSummary[stage.key] || { count: 0, value: 0 };
                    return (
                      <div
                        key={stage.key}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5"
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${stage.color}`}
                          >
                            {stage.label}
                          </span>
                          <span className="text-xs font-medium text-slate-600">
                            {summary.count} {summary.count === 1 ? "deal" : "deals"}
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-slate-900">
                          {formatCurrency(summary.value)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Recent Activity */}
              <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-3">
                <h2 className="text-sm font-semibold text-slate-900">Recent Activity Timeline</h2>
                <SearchBox value={search} onChange={setSearch} label="Search recent dashboard activity" placeholder="Activity, company, enquiry or staff…" className="mt-3" />
                {visibleActivities.length === 0 ? (
                  <p className="mt-6 text-center text-sm text-slate-500">
                    {data.recentActivities.length > 0 && search.trim()
                      ? "No matching activity."
                      : "No activity logged yet."}
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {visibleActivities.map((act) => (
                      <div
                        key={act.id}
                        className="rounded-xl border border-slate-100 bg-slate-50/50 p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                              {act.type.replace("_", " ")}
                            </span>
                            <span className="font-medium text-slate-700">{act.staff.name}</span>
                            {act.company && (
                              <Link
                                href={`/companies/${act.company.id}`}
                                className="min-w-0 break-words text-indigo-600 hover:underline"
                              >
                                • {act.company.name}
                              </Link>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {formatDateTime(act.occurredAt)}
                          </span>
                        </div>
                        <p className="mt-1 break-words text-sm text-slate-800">{act.summary}</p>
                        {act.outcome && (
                          <p className="mt-0.5 text-xs text-emerald-700">Outcome: {act.outcome}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )
      )}
    </div>
  );
}
