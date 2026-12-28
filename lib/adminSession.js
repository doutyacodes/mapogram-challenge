// Login session of the admin panel (/admin). Server-only.
//
// Its own cookie, separate from the app's user_token: neither works in place of the other.
// Every request reads the database again, so removing the super_admin role or changing the
// password ends open sessions at once.
import { createHash } from "node:crypto";
import jwt from "jsonwebtoken";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/utils";
import { ADMIN_LOGINS, ROLES, USERS } from "@/utils/schema/schema";

export const ADMIN_COOKIE = "admin_token";
const MAX_AGE_SECONDS = 8 * 60 * 60;

// Changes when the password changes, without revealing anything about it
const passwordMark = (hash) => createHash("sha256").update(hash).digest("hex").slice(0, 16);

export function setAdminCookie(response, login) {
  const token = jwt.sign(
    { scope: "admin", login_id: login.id, mark: passwordMark(login.password_hash) },
    process.env.JWT_SECRET,
    { expiresIn: MAX_AGE_SECONDS }
  );
  response.cookies.set(ADMIN_COOKIE, token, {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: MAX_AGE_SECONDS,
  });
}

export const clearAdminCookie = (response) =>
  response.cookies.set(ADMIN_COOKIE, "", { path: "/", httpOnly: true, sameSite: "strict", expires: new Date(0) });

/** The admin login row plus user details, but only while the user is a super admin. */
export async function findAdminLogin(where) {
  const [row] = await db
    .select({
      id: ADMIN_LOGINS.id,
      email: ADMIN_LOGINS.email,
      password_hash: ADMIN_LOGINS.password_hash,
      failed_attempts: ADMIN_LOGINS.failed_attempts,
      user_id: USERS.id,
      name: USERS.name,
      username: USERS.username,
      role: ROLES.name,
    })
    .from(ADMIN_LOGINS)
    .innerJoin(USERS, eq(USERS.id, ADMIN_LOGINS.user_id))
    .innerJoin(ROLES, eq(ROLES.id, USERS.role_id))
    .where(where)
    .limit(1);
  return row?.role === "super_admin" ? row : null;
}

/** The signed-in super admin for a cookie value, or null. */
export async function getSuperAdmin(token) {
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return null;
  }
  if (payload?.scope !== "admin" || !payload.login_id) return null;
  const login = await findAdminLogin(eq(ADMIN_LOGINS.id, payload.login_id));
  return login && passwordMark(login.password_hash) === payload.mark ? login : null;
}

/**
 * Wrap an admin API handler: replies 401 unless a super admin is signed in, and turns
 * unexpected errors into a plain 500. The handler gets (req, { params, admin }).
 */
export const withSuperAdmin = (handler) => async (req, context) => {
  try {
    const admin = await getSuperAdmin(req.cookies.get(ADMIN_COOKIE)?.value);
    if (!admin) return NextResponse.json({ message: "Please log in to the admin panel" }, { status: 401 });
    return await handler(req, { params: await context?.params, admin });
  } catch (error) {
    console.error(`${req.method} ${new URL(req.url).pathname} failed:`, error);
    return NextResponse.json({ message: "Something went wrong. Please try again." }, { status: 500 });
  }
};
