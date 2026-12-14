import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { withOrganization } from "@/lib/tenant-context";

export const instant = false;

export default async function ReminderCallPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await requireAuth("reminders:read");
  if (!user) notFound();

  const { id } = await params;
  const reminder = await withOrganization(user.organizationId, () => prisma.reminder.findFirst({
    where: { id, userId: user.id, targetType: "CUSTOM" },
    select: { title: true, companyName: true, callPhone: true },
  }));
  if (!reminder?.callPhone) notFound();

  return (
    <section className="mx-auto max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
      <h1 className="text-xl font-bold text-slate-900">{reminder.title}</h1>
      <p className="text-sm text-slate-600">{reminder.companyName}</p>
      <a className="inline-flex rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white" href={`tel:+${reminder.callPhone}`}>
        Call +{reminder.callPhone}
      </a>
      <Link className="block text-sm text-slate-600 underline" href="/reminders">Back to Reminders</Link>
    </section>
  );
}
