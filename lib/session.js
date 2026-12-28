// Who is making this request? Server-only.
import jwt from "jsonwebtoken";

/** The signed-in user's token contents, or null for guests, no token or a bad token. */
export function getSessionUser(req) {
  const token = req.cookies.get("user_token")?.value;
  if (!token) return null;
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    return payload?.id && !payload.isGuest ? payload : null;
  } catch {
    return null;
  }
}

/** Signed-in user id, or null. */
export const getUserId = (req) => getSessionUser(req)?.id ?? null;

/** A positive whole number, or null. */
export const toId = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * Google sign-in leaves a NextAuth session cookie behind. Once we have set our own
 * user_token it must go, or logging out would sign the person straight back in.
 * The cookie has a different name on https.
 */
export function clearNextAuthSession(response) {
  const expired = { path: "/", httpOnly: true, sameSite: "lax", expires: new Date(0) };
  response.cookies.set("next-auth.session-token", "", expired);
  response.cookies.set("__Secure-next-auth.session-token", "", { ...expired, secure: true });
}
