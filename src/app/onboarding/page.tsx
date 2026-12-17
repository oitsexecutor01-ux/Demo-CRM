"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  Calculator,
  Check,
  GraduationCap,
  HeartPulse,
  Laptop,
  Megaphone,
  SlidersHorizontal,
  Sparkles,
  Trophy,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { LoginBirdsBackground } from "@/components/LoginBirdsBackground";
import {
  ADDITIONAL_FEATURES,
  type AdditionalFeatureId,
  BASIC_FEATURE_LABELS,
  BUSINESS_CATEGORY_PRESETS,
  type BusinessCategoryId,
  getBusinessCategoryPreset,
} from "@/lib/business-categories";

const CATEGORY_ICONS: Record<BusinessCategoryId, React.ComponentType<{ className?: string }>> = {
  MARKETING: Megaphone,
  EDUCATION: GraduationCap,
  ACCOUNTS: Calculator,
  SPORTS: Trophy,
  REAL_ESTATE: Building2,
  IT_SAAS: Laptop,
  HEALTHCARE: HeartPulse,
  OTHER: Briefcase,
};

interface MeResponse {
  user?: {
    id: string;
    name: string;
    isOwner?: boolean;
    organization?: {
      id: string;
      name: string;
      businessCategory: string;
      customBusinessCategory: string;
      enabledFeatures?: AdditionalFeatureId[];
      featuresConfigured?: boolean;
      onboardingCompleted: boolean;
    } | null;
  };
}

export default function OnboardingPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<1 | 2>(1);
  const [companyName, setCompanyName] = useState("");
  const [alreadyCompleted, setAlreadyCompleted] = useState(false);
  const [selected, setSelected] = useState<BusinessCategoryId>("MARKETING");
  const [customCategory, setCustomCategory] = useState("");
  const [enabledFeatures, setEnabledFeatures] = useState<AdditionalFeatureId[]>([
    ...BUSINESS_CATEGORY_PRESETS[0].recommendedFeatures,
  ]);
  const [overwriteCatalog, setOverwriteCatalog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return null;
        }
        return (await res.json().catch(() => null)) as MeResponse | null;
      })
      .then((data) => {
        if (!active || !data?.user) return;
        const org = data.user.organization;
        if (org) {
          setCompanyName(org.name);
          setAlreadyCompleted(org.onboardingCompleted);
          const preset = getBusinessCategoryPreset(org.businessCategory);
          if (preset) {
            setSelected(preset.id);
            if (org.featuresConfigured) {
              setEnabledFeatures(org.enabledFeatures ?? []);
            } else {
              setEnabledFeatures([...preset.recommendedFeatures]);
            }
          }
          if (org.customBusinessCategory) {
            setCustomCategory(org.customBusinessCategory);
          }
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  const activePreset = getBusinessCategoryPreset(selected) ?? BUSINESS_CATEGORY_PRESETS[0];

  function handleSelectCategory(id: BusinessCategoryId) {
    setSelected(id);
    setError("");
    const preset = getBusinessCategoryPreset(id);
    setEnabledFeatures(preset ? [...preset.recommendedFeatures] : []);
  }

  function handleNextStep() {
    if (selected === "OTHER" && customCategory.trim().length < 2) {
      setError("Please enter your business category (at least 2 characters).");
      return;
    }
    setError("");
    setStep(2);
  }

  function toggleFeature(id: AdditionalFeatureId) {
    setEnabledFeatures((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/onboarding/category", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: selected,
          customCategory: selected === "OTHER" ? customCategory : "",
          enabledFeatures,
          overwriteCatalog: alreadyCompleted ? overwriteCatalog : true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to save your business category.");
      }
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save your business category.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-background via-secondary to-accent p-4 sm:p-6">
      <LoginBirdsBackground />
      <section className="relative z-10 w-full max-w-5xl rounded-2xl border border-border bg-card p-6 shadow-xl sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <div className="space-y-1">
            <BrandLogo />
            <h1 className="pt-2 text-2xl font-bold tracking-tight">
              {alreadyCompleted ? "Update category & features" : `Set up ${companyName || "your CRM"}`}
            </h1>
            <p className="text-sm text-muted-foreground">
              {step === 1
                ? "Step 1 of 2: Choose your business category to tailor your workspace."
                : `Step 2 of 2: Choose additional modules for ${selected === "OTHER" ? customCategory.trim() || "your business" : activePreset.label}.`}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-3 py-1.5 text-xs font-semibold">
              <span className={step === 1 ? "text-primary" : "text-muted-foreground"}>1. Category</span>
              <span className="text-muted-foreground">/</span>
              <span className={step === 2 ? "text-primary" : "text-muted-foreground"}>2. Features</span>
            </div>
            {alreadyCompleted && (
              <button
                type="button"
                onClick={() => router.replace("/")}
                className="rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-accent"
              >
                Back to Dashboard
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-muted-foreground">Loading your workspace…</div>
        ) : step === 1 ? (
          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div className="grid gap-3 sm:grid-cols-2">
                {BUSINESS_CATEGORY_PRESETS.map((preset) => {
                  const Icon = CATEGORY_ICONS[preset.id];
                  const isSelected = selected === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectCategory(preset.id)}
                      className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${
                        isSelected
                          ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                          : "border-border bg-background hover:border-primary/40 hover:bg-accent/40"
                      }`}
                    >
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                          isSelected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-foreground">{preset.label}</span>
                          {isSelected && <Check className="h-4 w-4 shrink-0 text-primary" />}
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">{preset.tagline}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {selected === "OTHER" && (
                <label className="grid gap-1.5 text-sm font-medium">
                  Your business category
                  <input
                    required
                    minLength={2}
                    maxLength={100}
                    placeholder="e.g., Logistics, Hospitality, Manufacturing"
                    className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
                    value={customCategory}
                    onChange={(e) => {
                      setCustomCategory(e.target.value);
                      setError("");
                    }}
                  />
                </label>
              )}
            </div>

            <aside className="flex flex-col justify-between rounded-xl border border-border bg-muted/30 p-5 lg:col-span-5">
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
                  <Sparkles className="h-4 w-4" />
                  Tailored CRM Preview
                </div>

                <div>
                  <h2 className="text-lg font-bold text-foreground">{activePreset.workspaceTitle}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">{activePreset.pipelineFocus}</p>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Recommended Flow
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {activePreset.workflowSteps.map((stepLabel, idx) => (
                      <span
                        key={stepLabel}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs font-medium"
                      >
                        <span className="text-primary">{idx + 1}.</span> {stepLabel}
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Pre-loaded Services
                  </p>
                  <div className="mt-2 space-y-2">
                    {activePreset.serviceGroups.map((group) => (
                      <div key={group.name} className="rounded-lg border border-border bg-background p-2.5">
                        <p className="text-xs font-semibold text-foreground">{group.name}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{group.services.join(" • ")}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-6 space-y-3">
                {error && (
                  <p role="alert" className="text-sm font-medium text-red-600">
                    {error}
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-95"
                >
                  Next: Choose Features
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </aside>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-primary" />
                  <h2 className="text-sm font-semibold text-foreground">
                    Additional Features ({enabledFeatures.length} selected)
                  </h2>
                </div>
                <span className="text-xs text-muted-foreground">
                  {selected === "OTHER"
                    ? "Select the additional modules you need"
                    : `Recommended for ${activePreset.shortLabel} pre-selected`}
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {ADDITIONAL_FEATURES.map((feature) => {
                  const checked = enabledFeatures.includes(feature.id);
                  const isRecommended = activePreset.recommendedFeatures.includes(feature.id);
                  return (
                    <label
                      key={feature.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                        checked
                          ? "border-primary/60 bg-primary/5 ring-1 ring-primary/20"
                          : "border-border bg-background hover:border-primary/30"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleFeature(feature.id)}
                        className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-foreground">{feature.label}</span>
                          {isRecommended && (
                            <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                              Recommended
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{feature.description}</p>
                      </div>
                    </label>
                  );
                })}
              </div>

              {alreadyCompleted && (
                <label className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2.5 text-sm">
                  <input
                    type="checkbox"
                    checked={overwriteCatalog}
                    onChange={(e) => setOverwriteCatalog(e.target.checked)}
                    className="h-4 w-4 rounded border-border"
                  />
                  <span>Replace current Categories &amp; Services with {activePreset.shortLabel} defaults</span>
                </label>
              )}
            </div>

            <aside className="flex flex-col justify-between rounded-xl border border-border bg-muted/30 p-5 lg:col-span-4">
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">Selected Category</p>
                  <p className="mt-1 text-base font-bold text-foreground">
                    {selected === "OTHER" ? customCategory.trim() || "Other Business" : activePreset.label}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Basic Features (Always Included)
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {BASIC_FEATURE_LABELS.map((item) => (
                      <span
                        key={item}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground"
                      >
                        <Check className="h-3 w-3 text-emerald-600" />
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-6 space-y-3">
                {error && (
                  <p role="alert" className="text-sm font-medium text-red-600">
                    {error}
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setStep(1);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-4 py-3 text-sm font-semibold hover:bg-accent"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex-1 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-95 disabled:opacity-50"
                  >
                    {busy ? "Setting up…" : "Finish & Open CRM"}
                  </button>
                </div>
              </div>
            </aside>
          </form>
        )}
      </section>
    </main>
  );
}
