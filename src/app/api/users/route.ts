import { withRealtime } from "@/lib/realtime/publish";
import { NextResponse } from "next/server";
import { PERMISSION_KEYS, permissionsForRole } from "@/lib/rbac";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { createUserSchema } from "@/lib/validators";
import { ApiError, handleApiError } from "@/lib/api-helpers";
import { crmReadScopes, teamUserSelect } from "@/lib/org-access";
import { creatableRoles, DEPARTMENT_DIVISIONS, isLowerRole } from "@/lib/organization";

export async function GET() {
  const { user, errorResponse } = await requireAuth("users:read");
  if (errorResponse) return errorResponse;
  try {
    const scope = await crmReadScopes(user);
    const users = await prisma.user.findMany({
      where: { id: scope.ownerIds, archivedAt: null }, orderBy: [{ isActive: "desc" }, { createdAt: "asc" }], select: teamUserSelect,
    });
    return NextResponse.json({ users });
  } catch (error) {
    return handleApiError(error);
  }
}

async function POSTHandler(request: Request) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const input = createUserSchema.parse(await request.json());
    if (input.roleTitle) {
      if (!user.isOwner && !user.manageTeam && (user.roleTitle || !creatableRoles(user).length)) throw new ApiError("Team management permission required.", 403);
      const ids = (await crmReadScopes(user)).ownerIds;
      const parent = await prisma.user.findFirst({ where: { id: input.reportsToId || user.id, isActive: true, archivedAt: null, AND: [{ id: ids }] } });
      if (!parent) throw new ApiError("Choose a reporting person in your team.", 403);
      const permissions = input.permissions || [];
      if (permissions.some(p => !PERMISSION_KEYS.includes(p as typeof PERMISSION_KEYS[number]) || (!user.isOwner && !(user.roleTitle ? user.permissions : permissionsForRole(user.role)).includes(p as typeof PERMISSION_KEYS[number])))) throw new ApiError("You cannot grant these permissions.", 403);
      const created = await prisma.user.create({ data: {
        name: input.name, email: input.email.toLowerCase(), passwordHash: await bcrypt.hash(input.password, 12),
        role: "SALES_STAFF", orgRole: "EXECUTIVE", roleTitle: input.roleTitle, departmentName: input.departmentName || null,
        reportsToId: parent.id, manageTeam: input.manageTeam || false, permissions, isActive: !input.invite,
      }, select: teamUserSelect });
      return NextResponse.json({ user: created }, { status: 201 });
    }
    if (user.roleTitle) throw new ApiError("Enter a custom role name when adding staff.", 400);
    const orgRole = input.orgRole;
    const legacyAdmin = !user.orgRole && user.role === "FOUNDER_ADMIN";
    if (orgRole ? !creatableRoles(user).includes(orgRole) : !legacyAdmin || !input.role) {
      throw new ApiError("You cannot create an account with this role.", 403);
    }
    let parent: Omit<typeof user, "organization"> = user;
    if (input.reportsToId && input.reportsToId !== user.id) {
      const scope = await crmReadScopes(user);
      const selected = await prisma.user.findFirst({
        where: { id: input.reportsToId, isActive: true, archivedAt: null, AND: [{ id: scope.ownerIds }] },
        select: teamUserSelect,
      });
      if (!selected) throw new ApiError("Choose an active reporting person in your team.", 403);
      parent = selected;
    }
    if (orgRole && !isLowerRole(parent, orgRole)) throw new ApiError("The reporting person must be above the new member's level.");
    const department = input.department || parent.department;
    if (orgRole === "MANAGER" && !department) throw new ApiError("Choose a department for the Manager.");
    if (parent.department && input.department && parent.department !== input.department) throw new ApiError("Choose the reporting person's department.");
    if (input.division && (!department || orgRole !== "EXECUTIVE" || !DEPARTMENT_DIVISIONS[department]?.includes(input.division))) {
      throw new ApiError("Choose a division in the reporting department.");
    }
    const created = await prisma.user.create({
      data: {
        name: input.name, email: input.email.toLowerCase(), passwordHash: await bcrypt.hash(input.password, 10),
        role: orgRole ? (orgRole === "FOUNDER" ? "FOUNDER_ADMIN" : "SALES_STAFF") : input.role,
        orgRole,
        department,
        division: input.division || parent.division,
        reportsToId: orgRole ? parent.id : null,
      },
      select: teamUserSelect,
    });
    return NextResponse.json({ user: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST = withRealtime("team", POSTHandler);
