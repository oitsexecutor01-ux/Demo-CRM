import { NextResponse } from "next/server";
import type { FeatureLaunchMode, UserRole } from "@prisma/client";
import { systemPrisma } from "@/lib/prisma";
import { hasUserPermission } from "@/lib/rbac";

export const PRODUCTION_FEATURE_KEY = "production";
export const PRODUCTION_AVAILABLE_NOTIFICATION_TITLE = "Production is now available";
export const PRODUCTION_AVAILABLE_NOTIFICATION_MESSAGE =
  "Production is now live for your account. Open the Production workspace from the sidebar to manage production batches and orders.";

export type FeatureAccessUser = {
  id: string;
  organizationId: string;
  role: UserRole;
  roleTitle?: string | null;
  isOwner?: boolean;
  manageTeam?: boolean;
  permissions?: string[];
  isActive?: boolean;
};

export type ProductionAccessState = {
  mode: FeatureLaunchMode;
  launchedForUser: boolean;
  hasRolePermission: boolean;
  canAccess: boolean;
  canWrite: boolean;
};

export async function getProductionAccessForUser(
  user: FeatureAccessUser | null | undefined,
): Promise<ProductionAccessState> {
  if (!user) {
    return {
      mode: "DISABLED",
      launchedForUser: false,
      hasRolePermission: false,
      canAccess: false,
      canWrite: false,
    };
  }

  const isActive = user.isActive !== false;
  const hasRolePermission = hasUserPermission(user, "production:read");
  const canWritePermission = hasUserPermission(user, "production:write");

  const launchDelegate = (systemPrisma as unknown as { featureLaunch?: typeof systemPrisma.featureLaunch }).featureLaunch;
  const accessDelegate = (systemPrisma as unknown as { featureLaunchAccess?: typeof systemPrisma.featureLaunchAccess }).featureLaunchAccess;
  if (!launchDelegate || !accessDelegate) {
    return {
      mode: "DISABLED",
      launchedForUser: false,
      hasRolePermission,
      canAccess: false,
      canWrite: false,
    };
  }

  const launch = await launchDelegate.findUnique({
    where: { key: PRODUCTION_FEATURE_KEY },
    select: { mode: true },
  });

  const mode: FeatureLaunchMode = launch?.mode ?? "DISABLED";
  let launchedForUser = false;

  if (isActive) {
    if (mode === "ALL_USERS") {
      launchedForUser = true;
    } else if (mode === "SELECTED_USERS") {
      const grant = await accessDelegate.findUnique({
        where: {
          featureKey_userId: {
            featureKey: PRODUCTION_FEATURE_KEY,
            userId: user.id,
          },
        },
        select: { id: true },
      });
      launchedForUser = Boolean(grant);
    }
  }

  const canAccess = launchedForUser && hasRolePermission;
  return {
    mode,
    launchedForUser,
    hasRolePermission,
    canAccess,
    canWrite: canAccess && canWritePermission,
  };
}

export async function requireProductionAccess(
  user: FeatureAccessUser,
  options?: { write?: boolean },
): Promise<{ access: ProductionAccessState; errorResponse: NextResponse | null }> {
  const access = await getProductionAccessForUser(user);

  if (!access.launchedForUser) {
    return {
      access,
      errorResponse: NextResponse.json(
        {
          error: "Production is coming soon and has not been launched for your account yet.",
          comingSoon: true,
        },
        { status: 403 },
      ),
    };
  }

  if (!access.hasRolePermission) {
    return {
      access,
      errorResponse: NextResponse.json(
        { error: "You do not have role permission to access Production." },
        { status: 403 },
      ),
    };
  }

  if (options?.write && !access.canWrite) {
    return {
      access,
      errorResponse: NextResponse.json(
        { error: "You do not have permission to modify Production records." },
        { status: 403 },
      ),
    };
  }

  return { access, errorResponse: null };
}
