import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { loadEnvConfig } from "@next/env";

// Match `next dev`: .env.local takes priority over .env. Prisma's CLI alone
// loads only .env, which can otherwise update a different database.
loadEnvConfig(process.cwd(), true);
const require = createRequire(import.meta.url);
try {
  for (const file of ["20261204_sales_flow.sql", "20261204_workflow_calendar.sql", "20261204_service_catalog.sql", "20261205_data_folders.sql", "20261205_campaigns.sql", "20261205_appointment_types.sql", "20261205_follow_up_statuses.sql", "20261205_unified_follow_ups.sql", "20261205_personal_notes.sql", "20261205_group_chat.sql", "20261208_follow_up_closing_date.sql", "20261208_daily_log_approval.sql", "20261209_organizations.sql", "20261210_platform_admin.sql", "20261212_calendar_entries.sql", "firebase-push.sql", "20261214_reminder_company_call.sql"]) {
    execFileSync(process.execPath, [
      require.resolve("prisma/build/index.js"), "db", "execute",
      "--file", resolve("prisma/updates", file),
      "--schema", resolve("prisma/schema.prisma"),
    ], { stdio: "inherit", env: process.env });
  }
  console.log("[CRM] Sales flow and step calendar database updates applied.");
} catch {
  console.error("[CRM] Sales flow database setup failed. Check the Neon connection, then run npm run db:update:sales-flow. Existing records have not been reset.");
  process.exitCode = 1;
}
