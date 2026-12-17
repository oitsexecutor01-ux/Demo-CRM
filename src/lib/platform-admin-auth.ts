import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const PLATFORM_COOKIE = "oits_platform_admin";
export const platformCookieOptions = {
  httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict" as const,
  path: "/", maxAge: 60 * 60 * 8,
};
// Bootstrap account requested by the platform owner. Only a bcrypt hash is stored.
// These server-only overrides allow rotation without changing company accounts.
export function platformCredentials() {
  return {
    email: (process.env.PLATFORM_ADMIN_EMAIL || "oits@gmail.com").trim().toLowerCase(),
    passwordHash: process.env.PLATFORM_ADMIN_PASSWORD_HASH || "$2b$12$/GewKWiIJrVJ1CUGoSwX3urb2muIs2LCWi9V9Rd7dCd9HgWsML7ne",
  };
}
function credentialVersion() {
  const { email, passwordHash } = platformCredentials();
  return createHash("sha256").update(`${email}:${passwordHash}`).digest("hex");
}
function key() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    if (process.env.NODE_ENV === "production") throw new Error("JWT_SECRET must be configured for platform sign-in.");
    return new TextEncoder().encode("oits-crm-dev-secret-change-in-production-min-32-chars");
  }
  return new TextEncoder().encode(secret);
}
export async function checkPlatformCredentials(email: string, password: string) {
  const account = platformCredentials();
  const valid = await bcrypt.compare(password, account.passwordHash);
  return valid && email.trim().toLowerCase() === account.email;
}
export async function signPlatformToken() {
  return new SignJWT({ version: credentialVersion() }).setProtectedHeader({ alg: "HS256" })
    .setSubject(platformCredentials().email).setIssuer("oits-platform").setAudience("platform-admin")
    .setIssuedAt().setExpirationTime("8h").sign(key());
}
export async function verifyPlatformToken(token: string) {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"], issuer: "oits-platform", audience: "platform-admin" });
    return payload.sub === platformCredentials().email && payload.version === credentialVersion();
  } catch { return false; }
}
export async function getPlatformAdmin(request?: Request) {
  let token: string | undefined;
  try {
    token = (await cookies()).get(PLATFORM_COOKIE)?.value;
  } catch {
    const cookieHeader = request?.headers.get("cookie") || "";
    const match = cookieHeader
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${PLATFORM_COOKIE}=`));
    token = match ? decodeURIComponent(match.slice(PLATFORM_COOKIE.length + 1)) : undefined;
  }
  return token && await verifyPlatformToken(token) ? { email: platformCredentials().email } : null;
}
export async function requirePlatformAdmin(request?: Request) {
  // SameSite cookies plus same-origin mutation checks protect administrative controls.
  if (request && request.method !== "GET") {
    const origin = request.headers.get("origin");
    if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== new URL(request.url).origin)) {
      return NextResponse.json({ error: "Cross-origin request denied." }, { status: 403 });
    }
  }
  if (!await getPlatformAdmin(request)) return NextResponse.json({ error: "Platform administrator sign-in required." }, { status: 401 });
  return null;
}
