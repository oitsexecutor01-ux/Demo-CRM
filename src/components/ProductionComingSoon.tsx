"use client";

import { Factory, Clock, ShieldCheck } from "lucide-react";

export function ProductionComingSoon() {
  return (
    <div className="relative flex min-h-[calc(100dvh-9rem)] w-full flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 shadow-sm">
      <video
        src="/production-workers-animation.mp4"
        autoPlay
        loop
        muted
        playsInline
        aria-label="Production warehouse operations animation showing workers near boxes, checking clipboards, and operating a forklift"
        className="absolute inset-0 h-full w-full object-cover"
      />

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/70 via-transparent to-slate-950/80" />

      <div className="relative z-10 p-5 sm:p-8">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-md">
            <Factory className="h-5 w-5" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/95 px-3 py-0.5 text-xs font-semibold text-slate-950 shadow-xs">
              <Clock className="h-3.5 w-3.5" />
              Coming Soon
            </span>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white drop-shadow-sm sm:text-3xl">
              Production — Coming Soon
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-200 drop-shadow-xs">
              We&apos;re preparing the Production workspace for your operations team. Batch scheduling,
              line tracking, and quality checks will open here as soon as your workspace is launched.
            </p>
          </div>
        </div>
      </div>

      <div className="relative z-10 p-5 sm:p-8">
        <div className="inline-flex items-center gap-2.5 rounded-2xl border border-white/15 bg-slate-950/70 px-4 py-3 text-xs text-slate-100 backdrop-blur-md sm:text-sm">
          <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-400" />
          <span>
            You will receive an in-app notification as soon as Production is available for your account.
          </span>
        </div>
      </div>
    </div>
  );
}
