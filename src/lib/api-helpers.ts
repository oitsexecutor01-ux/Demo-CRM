import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";

export class ApiError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export function handleApiError(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("CRM_CLIENT_RESTART_REQUIRED") ||
      (error instanceof Prisma.PrismaClientValidationError && /(?:organizationId|roleTitle|departmentName|isOwner|manageTeam|permissions)/.test(message) && /Unknown (?:field|argument)/.test(message))) {
    return NextResponse.json({ error: "The running CRM server is using an old database client. Run npx prisma generate, then restart with npm run dev.", code: "CLIENT_RESTART_REQUIRED" }, { status: 503 });
  }
  if (message.includes("CRM_STORAGE_LIMIT")) return NextResponse.json({ error: "Company storage limit reached (100 MB). Delete records to free space.", code: "STORAGE_LIMIT_REACHED" }, { status: 413 });
  if (/CRM_CROSS_COMPANY_REFERENCE|CRM_TENANT_IMMUTABLE/.test(message)) return NextResponse.json({ error: "Linked record is not in your company." }, { status: 403 });
  if (message.includes("CRM_ORGANIZATION_REQUIRED")) return NextResponse.json({ error: "Company authentication required." }, { status: 401 });
  if (error instanceof ApiError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof SyntaxError) {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }
  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    return NextResponse.json(
      {
        error: firstIssue?.message || "Validation failed.",
        issues: error.issues,
      },
      { status: 400 }
    );
  }

  // Prisma's external module can remain cached in a running Next.js process
  // after generation. Distinguish this from a missing database column (P2022).
  if ((error instanceof Prisma.PrismaClientUnknownRequestError || error instanceof Prisma.PrismaClientKnownRequestError) &&
    /DailyLog_status_check/.test(error.message + (error instanceof Prisma.PrismaClientKnownRequestError ? JSON.stringify(error.meta ?? {}) : ""))) {
    console.error("[CRM Daily Log Database Update Required]:", error);
    return NextResponse.json(
      { error: "Daily Log approval database update is pending. Restart using npm run dev to apply it, then refresh and submit again.", code: "SCHEMA_UPDATE_REQUIRED" },
      { status: 503 }
    );
  }
  if (error instanceof Prisma.PrismaClientValidationError &&
    /(?:prisma\.dailyLog\.|model [`'"]DailyLog[`'"])/.test(error.message) &&
    /Unknown (?:argument|field) [`'"](?:history|reviewRemark|approvedAt|startedAt)[`'"]/.test(error.message)) {
    console.error("[CRM Daily Log Client Restart Required]:", error);
    return NextResponse.json(
      { error: "Daily Log approval setup needs a CRM server restart. Stop the running server and run npm run dev to apply the database update and reload Prisma. Then refresh and submit your log again.", code: "CLIENT_RESTART_REQUIRED" },
      { status: 503 }
    );
  }
  if (error instanceof Prisma.PrismaClientValidationError &&
    /Unknown (?:argument|field) [`'"]expectedClosingDate[`'"]/.test(error.message)) {
    console.error("[CRM Follow-up Client Restart Required]:", error);
    return NextResponse.json(
      { error: "Follow-up update needs a CRM server restart. Stop the running server, run npm run dev to apply the database update and reload Prisma, then refresh this page and save again.", code: "CLIENT_RESTART_REQUIRED" },
      { status: 503 }
    );
  }
  if (error instanceof Prisma.PrismaClientValidationError &&
    /Unknown (?:argument|field) [`'"](?:workflowStep|workflowRecordId|workflowOriginStep|workflowOriginRecordId)[`'"]/.test(error.message)) {
    console.error("[CRM Client Restart Required]:", error);
    return NextResponse.json(
      { error: "Calendar update needs a CRM server restart. Stop the running server, then run npm run dev and refresh this page.", code: "CLIENT_RESTART_REQUIRED" },
      { status: 503 }
    );
  }

  if (
    (error instanceof Prisma.PrismaClientInitializationError &&
      ["P1001", "P1002", "P1017"].includes(error.errorCode ?? "")) ||
    (error instanceof Prisma.PrismaClientKnownRequestError &&
      ["P1001", "P1002", "P1017", "P2024"].includes(error.code))
  ) {
    console.error("[CRM Database Unavailable]:", error);
    return NextResponse.json(
      { error: "Database is temporarily unavailable. Please try again shortly.", code: "DATABASE_UNAVAILABLE" },
      { status: 503 }
    );
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2028") {
      console.error("[CRM Transaction Unavailable]:", error);
      return NextResponse.json(
        { error: "The database transaction could not finish. Please try again.", code: "TRANSACTION_UNAVAILABLE" },
        { status: 503 }
      );
    }
    if (["P2021", "P2022"].includes(error.code)) {
      console.error("[CRM Database Schema Pending]: Apply pending updates and restart the server.", error);
      return NextResponse.json(
        { error: "Database update pending. Please ask your administrator to complete the update.", code: "SCHEMA_UPDATE_REQUIRED" },
        { status: 503 }
      );
    }
    if (error.code === "P2002") {
      return NextResponse.json(
        { error: "A record with this unique value already exists." },
        { status: 409 }
      );
    }
    if (error.code === "P2025") {
      return NextResponse.json({ error: "Record not found." }, { status: 404 });
    }
    if (error.code === "P2003") {
      return NextResponse.json({ error: "A linked record does not exist or is still in use." }, { status: 400 });
    }
    if (error.code === "P2034") {
      return NextResponse.json({ error: "This record changed during your request. Refresh and try again." }, { status: 409 });
    }
  }

  console.error("[CRM API Error]:", error);
  return NextResponse.json(
    { error: "An unexpected server error occurred." },
    { status: 500 }
  );
}
