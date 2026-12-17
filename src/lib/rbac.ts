import { NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";

export type Permission =
  | "tasks:read"
  | "tasks:write"
  | "tasks:delete"
  | "logs:read"
  | "logs:write"
  | "logs:delete"
  | "attendance:read"
  | "attendance:write"
  | "attendance:delete"
  | "chat:read"
  | "chat:write"
  | "chat:delete"
  | "notes:read"
  | "notes:write"
  | "notes:delete"
  | "dashboard:read"
  | "dashboard:write"
  | "dashboard:delete"
  | "services:read"
  | "services:write"
  | "services:delete"
  | "assistant:read"
  | "assistant:write"
  | "assistant:delete"
  | "users:read"
  | "users:manage"
  | "companies:read"
  | "companies:write"
  | "companies:delete"
  | "contacts:read"
  | "contacts:write"
  | "contacts:delete"
  | "leads:read"
  | "leads:write"
  | "leads:convert"
  | "leads:delete"
  | "enquiries:read"
  | "enquiries:write"
  | "enquiries:delete"
  | "enquiries:convert_client"
  | "clients:read"
  | "clients:write"
  | "activities:read"
  | "activities:write"
  | "followups:read"
  | "followups:write"
  | "followups:delete"
  | "appointments:read"
  | "appointments:write"
  | "appointments:delete"
  | "reminders:read"
  | "reminders:write"
  | "imports:read"
  | "imports:write"
  | "assignments:manage"
  | "quotations:read"
  | "quotations:write"
  | "reports:read"
  | "receipts:read"
  | "receipts:write"
  | "handoffs:read"
  | "handoffs:write"
  | "handoffs:assign"
  | "integrations:read"
  | "integrations:write"
  | "oculix:review"
  | "production:read"
  | "production:write";

const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<Permission>> = {
  FOUNDER_ADMIN: new Set<Permission>([
"tasks:read", "tasks:write", "tasks:delete", "logs:read", "logs:write", "logs:delete", "attendance:read", "attendance:write", "attendance:delete", "chat:read", "chat:write", "chat:delete", "notes:read", "notes:write", "notes:delete", "dashboard:read", "dashboard:write", "dashboard:delete", "services:read", "services:write", "services:delete", "assistant:read", "assistant:write", "assistant:delete",
    "users:read",
    "users:manage",
    "companies:read",
    "companies:write",
    "companies:delete",
    "contacts:read",
    "contacts:write",
    "contacts:delete",
    "leads:read",
    "leads:write",
    "leads:convert",
    "leads:delete",
    "enquiries:read",
    "enquiries:write",
    "enquiries:delete",
    "enquiries:convert_client",
    "clients:read",
    "clients:write",
    "activities:read",
    "activities:write",
    "followups:read",
    "followups:write",
    "followups:delete",
    "appointments:read",
    "appointments:write",
    "appointments:delete",
    "reminders:read",
    "reminders:write",
    "imports:read",
    "imports:write",
    "assignments:manage",
    "quotations:read",
    "quotations:write",
    "reports:read",
    "receipts:read",
    "receipts:write",
    "handoffs:read",
    "handoffs:write",
    "handoffs:assign",
    "integrations:read",
    "integrations:write",
    "oculix:review",
    "production:read",
    "production:write",
  ]),
  SALES_MANAGER: new Set<Permission>([
    "users:read",
    "companies:read",
    "companies:write",
    "companies:delete",
    "contacts:read",
    "contacts:write",
    "contacts:delete",
    "leads:read",
    "leads:write",
    "leads:convert",
    "leads:delete",
    "enquiries:read",
    "enquiries:write",
    "enquiries:delete",
    "enquiries:convert_client",
    "clients:read",
    "clients:write",
    "activities:read",
    "activities:write",
    "followups:read",
    "followups:write",
    "followups:delete",
    "appointments:read",
    "appointments:write",
    "appointments:delete",
    "reminders:read",
    "reminders:write",
    "imports:read",
    "imports:write",
    "assignments:manage",
    "quotations:read",
    "quotations:write",
    "reports:read",
    "receipts:read",
    "receipts:write",
    "handoffs:read",
    "handoffs:write",
    "handoffs:assign",
    "integrations:read",
    "integrations:write",
    "production:read",
    "production:write",
  ]),
  SALES_STAFF: new Set<Permission>([
    "users:read",
    "companies:read",
    "companies:write",
    "contacts:read",
    "contacts:write",
    "leads:read",
    "leads:write",
    "leads:convert",
    "enquiries:read",
    "enquiries:write",
    "enquiries:convert_client",
    "clients:read",
    "clients:write",
    "activities:read",
    "activities:write",
    "followups:read",
    "followups:write",
    "appointments:read",
    "appointments:write",
    "reminders:read",
    "reminders:write",
    "imports:read",
    "imports:write",
    "quotations:read",
    "quotations:write",
    "reports:read",
    "handoffs:read",
    "integrations:read",
    "integrations:write",
  ]),
  DELIVERY_STAFF: new Set<Permission>([
    "users:read",
    "companies:read",
    "contacts:read",
    "enquiries:read",
    "clients:read",
    "clients:write",
    "activities:read",
    "activities:write",
    "followups:read",
    "appointments:read",
    "reminders:read",
    "reminders:write",
    "quotations:read",
    "receipts:read",
    "handoffs:read",
    "handoffs:write",
    "production:read",
    "production:write",
  ]),
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function forbiddenResponse(message = "You do not have permission to perform this action.") {
  return NextResponse.json({ error: message }, { status: 403 });
}

export const ROLE_LABELS: Record<UserRole, string> = {
  FOUNDER_ADMIN: "Founder / Admin",
  SALES_MANAGER: "Sales Manager",
  SALES_STAFF: "Telecaller / Sales Staff",
  DELIVERY_STAFF: "Delivery Staff",
};

export const PERMISSION_KEYS = [...ROLE_PERMISSIONS.FOUNDER_ADMIN];

export function permissionsForRole(role: UserRole): Permission[] { return [...ROLE_PERMISSIONS[role]]; }

export function hasUserPermission(user: { role: UserRole; roleTitle?: string | null; isOwner?: boolean; manageTeam?: boolean; permissions?: string[] }, permission: Permission): boolean {
  if (user.isOwner) return true;
  if (user.roleTitle) return (permission.startsWith("users:") && !!user.manageTeam) || !!user.permissions?.includes(permission);
  return hasPermission(user.role, permission);
}
