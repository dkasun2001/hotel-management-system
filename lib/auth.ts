import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth-server";
import { Role } from "@prisma/client";

/**
 * Authoritative session read (hits the DB unless Better Auth's own cookie
 * cache is still fresh). Takes a plain Headers object rather than calling
 * next/headers itself so proxy.ts — which runs outside the Server
 * Component/Route Handler request scope next/headers requires — can share
 * this exact same logic instead of trusting its cookie-cache-only check.
 */
export async function getSessionFromHeaders(requestHeaders: Headers) {
  const result = await auth.api.getSession({ headers: requestHeaders });
  if (!result) return null;

  // Re-validate on every read (not just at login) so a deactivated account
  // loses access as soon as its cached session data expires, even if the
  // underlying session row hasn't been explicitly revoked yet.
  if (!(result.user as { is_active?: boolean }).is_active) return null;

  return { ...result.session, user: result.user };
}

export async function getSession() {
  return getSessionFromHeaders(await headers());
}

export async function requireRole(allowedRoles: (Role | string)[]) {
  const session = await getSession();

  if (!session || !session.user) {
    return {
      session: null,
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const userRole = (session.user as { role?: string }).role;

  if (!userRole || !allowedRoles.includes(userRole as Role)) {
    return {
      session: null,
      error: NextResponse.json(
        { error: "Forbidden: Insufficient privileges" },
        { status: 403 }
      ),
    };
  }

  return { session, error: null };
}
