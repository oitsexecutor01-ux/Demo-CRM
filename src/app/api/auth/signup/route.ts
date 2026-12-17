import { randomBytes, createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { systemPrisma } from "@/lib/prisma";
import { workspaceSignupSchema } from "@/lib/workspace";
import { ApiError, handleApiError } from "@/lib/api-helpers";
import { sendAccountEmail } from "@/lib/account-email";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const input = workspaceSignupSchema.parse(await request.json());
    const verificationRequired = process.env.SIGNUP_REQUIRE_EMAIL_VERIFICATION === "true";
    if (verificationRequired && (!process.env.ACCOUNT_EMAIL_WEBHOOK_URL || !process.env.ACCOUNT_EMAIL_WEBHOOK_SECRET || !process.env.APP_URL)) {
      throw new ApiError("Company signup needs verification email setup. Contact the CRM service provider.", 503);
    }
    const passwordHash = await bcrypt.hash(input.password, 12);
    // Each signup creates a fresh organization. Failed account setup rolls back
    // every row so the email can be retried without leaving a partial company.
    const sessionToken = await systemPrisma.$transaction(async tx => {
      const organization = await tx.organization.create({ data: { name: input.companyName, onboardingCompleted: false } });
      const user = await tx.user.create({ data: {
        organizationId: organization.id, name: input.name, email: input.email, passwordHash,
        role: "FOUNDER_ADMIN", orgRole: "FOUNDER", roleTitle: input.roleTitle, isOwner: true, manageTeam: true, isActive: !verificationRequired,
      } });
      await tx.serviceCatalog.create({ data: { id: `catalog:${organization.id}`, organizationId: organization.id, categories: [] } });
      if (!verificationRequired) {
        // Sign before commit so a missing JWT configuration cannot strand signup.
        return signSessionToken({ sub: user.id, name: user.name, email: user.email, role: user.role });
      }
      const token = randomBytes(32).toString("hex");
      await tx.accountToken.create({ data: { organizationId: organization.id, userId: user.id,
        tokenHash: createHash("sha256").update(token).digest("hex"), kind: "VERIFY", expiresAt: new Date(Date.now() + 86400000) } });
      const url = new URL("/verify", process.env.APP_URL);
      url.searchParams.set("token", token);
      await sendAccountEmail(input.email, url.toString(), "verify");
      return null;
    }, { timeout: 20000 });
    const response = NextResponse.json({ verificationRequired,
      message: verificationRequired ? "Check your email to verify your company account." : "Your company account is ready.",
    }, { status: 201 });
    if (sessionToken) response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 7,
    });
    return response;
  } catch (error) { return handleApiError(error); }
}
