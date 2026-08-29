import { NextResponse, type NextRequest } from "next/server";
import { getCookieCache } from "better-auth/cookies";
import { getSessionFromHeaders } from "@/lib/auth";

function getDefaultRedirect(role: string): string {
  switch (role) {
    case "Owner":
    case "Manager":
      return "/dashboard";
    case "Receptionist":
      return "/receptionist";
    case "Cleaner":
      return "/cleaner";
    case "Cooker":
      return "/kitchen";
    default:
      return "/unassigned";
  }
}

export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const cached = await getCookieCache(req);
  const cachedUser = cached?.user as { role?: string; is_active?: boolean } | undefined;
  // A cache hit must still honor is_active, matching lib/auth.ts's
  // getSessionFromHeaders — otherwise a deactivated account whose cache
  // gets (re)written (e.g. by the DB fallback below) is let straight back
  // in here while (auth)/layout.tsx's own is_active check keeps bouncing
  // it to /login, producing a redirect loop between the two.
  let authenticated = !!cached && cachedUser?.is_active !== false;
  let role = cachedUser?.role;

  // The cookie cache is a fast, DB-free check, but it expires well before
  // the real session does (cookieCache.maxAge, lib/auth-server.ts) — a
  // stale cache must never be treated as "logged out" on its own, or every
  // user gets bounced to /login the moment it lapses despite still having
  // a valid multi-day session. Proxy runs the Node.js runtime in this
  // Next.js version (see node_modules/next/dist/docs .../proxy.md), so a
  // real DB-backed lookup here is safe and cheap relative to a spurious
  // forced re-login.
  if (!authenticated) {
    const session = await getSessionFromHeaders(req.headers);
    if (session?.user) {
      authenticated = true;
      role = (session.user as { role?: string }).role;
    }
  }

  if (path === "/login") {
    if (authenticated) {
      return NextResponse.redirect(new URL(getDefaultRedirect(role ?? ""), req.url));
    }
    return NextResponse.next();
  }

  if (!authenticated) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  if (path.startsWith("/staff") || path.startsWith("/rooms") || path.startsWith("/reports")) {
    if (path === "/staff/attendance" && role === "Receptionist") {
      // Allow receptionist access to submit logs
    } else if (role !== "Owner" && role !== "Manager") {
      return NextResponse.redirect(new URL("/unassigned", req.url));
    }
  }

  if (path.startsWith("/compliance")) {
    if (role !== "Owner") {
      return NextResponse.redirect(new URL("/unassigned", req.url));
    }
  }

  if (path.startsWith("/receptionist")) {
    if (role !== "Receptionist" && role !== "Owner" && role !== "Manager") {
      return NextResponse.redirect(new URL("/unassigned", req.url));
    }
  }

  if (path.startsWith("/cleaner")) {
    if (role !== "Cleaner" && role !== "Owner" && role !== "Manager") {
      return NextResponse.redirect(new URL("/unassigned", req.url));
    }
  }

  if (path.startsWith("/kitchen")) {
    if (role !== "Cooker" && role !== "Owner" && role !== "Manager") {
      return NextResponse.redirect(new URL("/unassigned", req.url));
    }
  }

  if (path.startsWith("/inventory")) {
    if (role !== "Receptionist" && role !== "Owner" && role !== "Manager") {
      return NextResponse.redirect(new URL("/unassigned", req.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/login",
    "/dashboard/:path*",
    "/compliance/:path*",
    "/staff/:path*",
    "/rooms/:path*",
    "/receptionist/:path*",
    "/cleaner/:path*",
    "/kitchen/:path*",
    "/reports/:path*",
    "/inventory/:path*",
    "/notices/:path*",
  ],
};
