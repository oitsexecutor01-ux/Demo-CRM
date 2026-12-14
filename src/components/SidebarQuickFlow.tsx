"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import "./QuickFlow.css";

export const FLOW_STEPS = [
  { step: 1, label: "Data", shortLabel: "Data", hint: "Save company details", href: "/data" },
  { step: 2, label: "Campaigns", shortLabel: "Campaigns", hint: "Plan outreach & select leads", href: "/campaigns" },
  { step: 3, label: "Leads", shortLabel: "Leads", hint: "Qualify & prepare quotation", href: "/leads" },
  { step: 4, label: "Enquiry", shortLabel: "Enquiry", hint: "Negotiate, win or repeat", href: "/enquiries" },
  { step: 5, label: "Clients", shortLabel: "Clients", hint: "Convert & onboard", href: "/clients" },
];

function matchesStep(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SidebarQuickActionLink({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const isActive = FLOW_STEPS.some((s) => matchesStep(pathname, s.href));

  return (
    <div className="mb-2">
      <Link
        href={FLOW_STEPS[0].href}
        onClick={() => onNavigate?.()}
        className={cn(
          "flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-all",
          isActive
            ? "border-indigo-500 bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
            : "border-slate-800 bg-slate-900/70 text-indigo-300 hover:bg-slate-800/80 hover:text-white"
        )}
      >
        <span className="flex items-center gap-3">
          <Zap className="h-4 w-4 shrink-0" />
          <span>Quick Actions</span>
        </span>
        <span
          className={cn(
            "rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider",
            isActive ? "bg-white/20 text-white" : "bg-indigo-500/15 text-indigo-400"
          )}
        >
          5 Steps
        </span>
      </Link>
    </div>
  );
}

export function MainQuickFlowPipeline() {
  const pathname = usePathname();

  const activeIdx = FLOW_STEPS.findIndex((s) => matchesStep(pathname, s.href));
  if (activeIdx === -1) {
    return null;
  }

  return (
    <div className="quick-flow-pipeline border-b border-slate-200/80 bg-slate-50/95 backdrop-blur-xs">
      <div className="mx-auto w-full max-w-7xl px-3 py-2.5 sm:px-6 sm:pt-4 sm:pb-3 lg:px-8">
        <div className="mb-2 hidden items-center justify-between px-1 sm:flex">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-indigo-600" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Quick Actions Pipeline
            </span>
          </div>
        </div>

        <div className="quick-flow-panel overflow-x-auto rounded-xl border border-slate-200/90 bg-white p-1 shadow-xs sm:rounded-2xl sm:p-2">
          {/* Desktop / Tablet: 5-step pipeline */}
          <div className="hidden min-w-max items-center gap-2 sm:flex lg:min-w-0">
            {FLOW_STEPS.map((item, idx) => {
              const isActive = idx === activeIdx;

              return (
                <React.Fragment key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={isActive ? "step" : undefined}
                    data-active={isActive}
                    data-flow-step={item.step}
                    className={cn(
                      "quick-flow-step flex min-w-[185px] flex-1 items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 transition-all lg:min-w-0",
                      isActive
                        ? "border-indigo-100 bg-indigo-50/80 shadow-2xs"
                        : "border-transparent hover:bg-slate-50"
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={cn(
                          "quick-flow-number flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors",
                          isActive
                            ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                            : "border border-slate-200 bg-slate-100 text-slate-400"
                        )}
                      >
                        {`0${item.step}`}
                      </span>
                      <div className="min-w-0">
                        <div
                          className={cn(
                            "quick-flow-title truncate text-xs font-semibold lg:text-sm",
                            isActive ? "text-indigo-700" : "text-slate-600"
                          )}
                        >
                          Step {item.step}: {item.label}
                        </div>
                        <div className="quick-flow-hint truncate text-[11px] text-slate-400">
                          {item.hint}
                        </div>
                      </div>
                    </div>

                    {isActive && (
                      <span className="quick-flow-current shrink-0 text-[9px] font-bold uppercase tracking-wider text-indigo-500">
                        Current
                      </span>
                    )}
                  </Link>

                  {idx < FLOW_STEPS.length - 1 && (
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {/* Mobile: Five equal navigation steps */}
          <div className="flex items-center justify-between gap-2 sm:hidden">
            <div className="grid min-w-0 flex-1 grid-cols-5 gap-1">
              {FLOW_STEPS.map((item, idx) => {
                const isActive = idx === activeIdx;
  
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "step" : undefined}
                    data-active={isActive}
                    data-flow-step={item.step}
                    className={cn(
                      "quick-flow-step flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-1 py-1.5 transition-all",
                      isActive
                        ? "border-indigo-200 bg-indigo-50 shadow-2xs"
                        : "border-transparent hover:bg-slate-50"
                    )}
                  >
                    <span
                      className={cn(
                        "quick-flow-number flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                        isActive
                          ? "bg-indigo-600 text-white"
                          : "border border-slate-200 bg-slate-100 text-slate-400"
                      )}
                    >
                      {item.step}
                    </span>
                    <span
                      className={cn(
                        "quick-flow-title block w-full truncate text-center text-[10px] font-semibold",
                        isActive ? "text-indigo-700" : "text-slate-600"
                      )}
                    >
                      {item.shortLabel}
                    </span>
                  </Link>
                );
              })}
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}

export function MobileQuickActions({ onClose }: { onClose: () => void }) {
  const pathname = usePathname();

  const activeIdx = FLOW_STEPS.findIndex((s) => matchesStep(pathname, s.href));
  return (
    <div className="quick-flow-panel w-full rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xl">
      <div className="mb-2 flex items-center justify-between px-1.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Quick Actions
        </span>

      </div>

      <div className="space-y-1">
        {FLOW_STEPS.map((item, idx) => {
          const isActive = idx === activeIdx;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "step" : undefined}
              data-active={isActive}
              data-flow-step={item.step}
              onClick={() => onClose()}
              className={cn(
                "quick-flow-step flex min-h-12 items-center justify-between rounded-xl px-2.5 py-2 text-xs font-semibold transition",
                isActive
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-700 hover:bg-slate-50"
              )}
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "quick-flow-number flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold",
                    isActive
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-500"
                  )}
                >
                  {item.step}
                </span>
                <span className="quick-flow-title">
                  Step {item.step}: {item.label}
                </span>
              </div>
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
            </Link>
          );
        })}
      </div>

    </div>
  );
}
