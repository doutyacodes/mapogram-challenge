// POST /api/admin/auth/password { current_password, new_password } - change the admin password.
// Other open admin sessions end; this one continues with a new cookie.
import { NextResponse } from "next/server";
import { compare, hash } from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "@/utils";
import { ADMIN_LOGINS } from "@/utils/schema/schema";
import { setAdminCookie, withSuperAdmin } from "@/lib/adminSession";

const MIN_LENGTH = 10;

export const POST = withSuperAdmin(async (req, { admin }) => {
  const body = await req.json().catch(() => null);
  const current = typeof body?.current_password === "string" ? body.current_password : "";
  const next = typeof body?.new_password === "string" ? body.new_password : "";

  if (!(await compare(current, admin.password_hash))) {
    return NextResponse.json({ message: "Your current password is wrong" }, { status: 400 });
  }
  // bcrypt only looks at the first 72 bytes
  if (next.length < MIN_LENGTH || Buffer.byteLength(next) > 72) {
    return NextResponse.json({ message: `Use at least ${MIN_LENGTH} characters (72 at most)` }, { status: 400 });
  }
  if (next === current) {
    return NextResponse.json({ message: "Choose a password you are not using now" }, { status: 400 });
  }

  const password_hash = await hash(next, 12);
  await db.update(ADMIN_LOGINS).set({ password_hash }).where(eq(ADMIN_LOGINS.id, admin.id));

  const response = NextResponse.json({ message: "Password changed" });
  setAdminCookie(response, { ...admin, password_hash });
  return response;
});
