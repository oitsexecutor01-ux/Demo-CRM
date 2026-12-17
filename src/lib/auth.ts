import { SESSION_COOKIE_NAME, verifySessionToken, type SessionPayload } from "./session-token";
import { requestPermission } from "./request-permission";
import { withSystemAccess } from "./tenant-context";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "./prisma";
import { handleApiError } from "./api-helpers";
import { forbiddenResponse, hasPermission, type Permission } from "./rbac";

export { SESSION_COOKIE_NAME, signSessionToken, verifySessionToken } from "./session-token";
export type { SessionPayload } from "./session-token";

export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function getAuthenticatedUser() {
  const session = await getSession();
  if (!session) return null;
  try {
    const user = await withSystemAccess(() => prisma.user.findUnique({
      where: { id: session.sub, organization: { isSuspended: false } },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        organizationId: true, roleTitle: true, departmentName: true, isOwner: true, manageTeam: true, permissions: true,
        orgRole: true,
        department: true,
        division: true,
        reportsToId: true,
        isActive: true,
        organization: {
          select: {
            id: true,
            name: true,
            businessCategory: true,
            customBusinessCategory: true,
            enabledFeatures: true,
            featuresConfigured: true,
            onboardingCompleted: true,
          },
        },
      },
    }));
    if (!user || !user.isActive) return null;
    return user;
  } catch {
    return null;
  }
}

export async function requireAuth(permission?: Permission) {
  const session = await getSession();
  if (!session) {
    return {
      user: null,
      errorResponse: NextResponse.json({ error: "Authentication required." }, { status: 401 }),
    };
  }

  try {
    const user = await withSystemAccess(() => prisma.user.findUnique({
      where: { id: session.sub, organization: { isSuspended: false } },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        organizationId: true, roleTitle: true, departmentName: true, isOwner: true, manageTeam: true, permissions: true,
        orgRole: true,
        department: true,
        division: true,
        reportsToId: true,
        isActive: true,
        organization: {
          select: {
            id: true,
            name: true,
            businessCategory: true,
            customBusinessCategory: true,
            enabledFeatures: true,
            featuresConfigured: true,
            onboardingCompleted: true,
          },
        },
      },
    }));

    if (!user || !user.isActive) {
      return {
        user: null,
        errorResponse: NextResponse.json({ error: "Account is inactive or not found." }, { status: 401 }),
      };
    }

    try {
      const h = await headers();
      if (user.organizationId !== "legacy-sivan-films" && (h.get("x-crm-path") || "").startsWith("/api/sheets")) {
        return { user: null, errorResponse: forbiddenResponse("Company-specific Google Sheets credentials must be configured before connecting spreadsheets.") };
      }
    } catch { /* Direct server calls have no proxy headers. */ }
    let implied: Permission | undefined;
    if (user.roleTitle && !user.isOwner) {
      try { const h = await headers(); implied = requestPermission(h.get("x-crm-path") || "", h.get("x-crm-method") || "GET"); } catch { /* Direct server calls have no proxy headers. */ }
    }
    if ([permission, implied].some(required => required && !(user.isOwner || (user.roleTitle ? (required.startsWith("users:") && user.manageTeam) || user.permissions.includes(required) : hasPermission(user.role, required))))) {
      return {
        user: null,
        errorResponse: forbiddenResponse(),
      };
    }

    return { user, errorResponse: null };
  } catch (error) {
    return { user: null, errorResponse: handleApiError(error) };
  }
}
