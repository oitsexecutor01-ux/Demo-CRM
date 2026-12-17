"use client";

import { PasswordInput } from "@/components/PasswordInput";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandLogo } from "@/components/BrandLogo";
import { LoginBirdsBackground } from "@/components/LoginBirdsBackground";
export default function SignupPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", companyName: "", email: "", password: "", roleTitle: "Owner" });
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [done, setDone] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try { const r = await fetch("/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) }); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "Unable to create account."); if (d.verificationRequired) setDone(true); else { router.replace("/onboarding"); router.refresh(); } }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to create account."); } finally { setBusy(false); }
  }
  return <main className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-background via-secondary to-accent p-5"><LoginBirdsBackground /><section className="relative z-10 w-full max-w-lg space-y-5 rounded-2xl border border-border bg-card p-7"><BrandLogo /><h1 className="text-2xl font-bold">Create your company account</h1><p className="text-sm text-muted-foreground">Your company gets its own team, private CRM records and 100 MB of storage.</p>{done ? <p role="status">Check your email to verify your account, then sign in to set up your company and invite your team.</p> : <form onSubmit={submit} className="space-y-4">{([['name','Your name'],['companyName','Company name'],['roleTitle','Your role'],['email','Email'],['password','Password']] as const).map(([key,label]) => { const Field = key === "password" ? PasswordInput : "input"; return <label key={key} className="grid gap-1 text-sm">{label}<Field required autoComplete={key === "password" ? "new-password" : key === "email" ? "email" : undefined} type={key === "password" ? "password" : key === "email" ? "email" : "text"} minLength={key === "password" ? 8 : 1} maxLength={key === "password" ? 128 : key === "email" ? 254 : 160} className="rounded-lg border border-border bg-background px-3 py-2" value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} /></label>; })}{error && <p role="alert" className="text-sm text-red-600">{error}</p>}<button disabled={busy} className="w-full rounded-lg bg-primary px-4 py-3 text-primary-foreground disabled:opacity-50">{busy ? "Creating account…" : "Create account"}</button></form>}<p className="text-sm">Already have an account? <Link className="font-semibold underline" href="/login">Sign in</Link></p><p className="text-xs text-muted-foreground">Joining an existing company? Open the invitation link from your reporting manager.</p></section></main>;
}
