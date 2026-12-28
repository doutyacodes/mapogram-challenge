// Admin checks. The role is always read from the database, never trusted from a token,
// so removing someone's role takes effect immediately.
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/utils";
import { ROLES, USERS } from "@/utils/schema/schema";
import { getUserId } from "@/lib/session";

export async function getRoleName(userId) {
  if (!userId) return null;
  const [row] = await db
    .select({ role: ROLES.name })
    .from(USERS)
    .innerJoin(ROLES, eq(ROLES.id, USERS.role_id))
    .where(eq(USERS.id, userId))
    .limit(1);
  return row?.role ?? null;
}

/**
 * For app routes that only super admins and official admins may call.
 * Returns { userId, role } or { response } to send back.
 */
export async function requireOfficialAdmin(req) {
  const userId = getUserId(req);
  if (!userId) {
    return { response: NextResponse.json({ message: "Authentication required" }, { status: 401 }) };
  }
  const role = await getRoleName(userId);
  if (role !== "super_admin" && role !== "official_admin") {
    return { response: NextResponse.json({ message: "Admin access required" }, { status: 403 }) };
  }
  return { userId, role };
}
