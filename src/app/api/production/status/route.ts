import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { getProductionAccessForUser } from "@/lib/feature-launch";

export async function GET() {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const access = await getProductionAccessForUser(user);
    return NextResponse.json(
      {
        launchedForUser: access.launchedForUser,
        hasRolePermission: access.hasRolePermission,
        canAccess: access.canAccess,
        canWrite: access.canWrite,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
