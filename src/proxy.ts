import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifySessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";

const PUBLIC_PATHS = ["/platform-admin", "/api/platform-admin", "/signup", "/verify", "/accept-invite", "/api/auth/signup", "/api/auth/verify", "/api/auth/accept-invite", "/login", "/api/auth/login", "/api/health", "/api/webhooks"];
const PUBLIC_ASSETS = new Set([
  "/ai/robot-assistant.mp4",
  "/production-workers-animation.mp4",
  "/sw.js",
  "/offline.html",
  "/offline.css",
  "/honey-glow.css",
  "/offline.js",
  "/manifest.webmanifest",
  "/pwa/icon-192.png",
  "/pwa/icon-512.png",
  "/pwa/apple-touch-icon.png",
  "/pwa/oits-crm-192.png",
  "/pwa/oits-crm-512.png",
  "/pwa/oits-crm-maskable-512.png",
  "/pwa/oits-crm-apple-touch.png",
  "/branding/oits-crm-logo.png",
]);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon.ico") ||
    PUBLIC_ASSETS.has(pathname) ||
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? await verifySessionToken(token) : null;

  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-crm-path", pathname);
  requestHeaders.set("x-crm-method", request.method);
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
