import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getPlatformAdmin } from "@/lib/platform-admin-auth";
import { AnnouncementsPanel } from "./AnnouncementsPanel";

async function ProtectedAnnouncements() {
  const admin = await getPlatformAdmin();
  if (!admin) redirect("/platform-admin/login");
  return <AnnouncementsPanel email={admin.email} />;
}

export default function PlatformAdminAnnouncementsPage() {
  return (
    <Suspense fallback={<p className="p-8">Loading Announcements…</p>}>
      <ProtectedAnnouncements />
    </Suspense>
  );
}
