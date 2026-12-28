// POST /api/admin/auth/login { email, password } - log in to the admin panel
import { NextResponse } from "next/server";
import { compare, hashSync } from "bcryptjs";
import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/utils";
import { ADMIN_LOGINS } from "@/utils/schema/schema";
import { findAdminLogin, setAdminCookie } from "@/lib/adminSession";

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

// Compared against when the email is unknown, so both cases take equally long
const DUMMY_HASH = hashSync("no such admin", 12);

export async function POST(req) {
  try {
    const body = await req.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!email || !password) {
      return NextResponse.json({ message: "Enter your email and password" }, { status: 400 });
    }

    const [locked] = await db
      .select({ id: ADMIN_LOGINS.id })
      .from(ADMIN_LOGINS)
      .where(and(eq(ADMIN_LOGINS.email, email), gt(ADMIN_LOGINS.locked_until, sql`NOW()`)))
      .limit(1);
    if (locked) {
      return NextResponse.json(
        { message: `Too many wrong passwords. Try again in ${LOCK_MINUTES} minutes.` },
        { status: 429 }
      );
    }

    const login = await findAdminLogin(eq(ADMIN_LOGINS.email, email));
    const passwordOk = await compare(password, login?.password_hash ?? DUMMY_HASH);

    if (!login || !passwordOk) {
      if (login) {
        // MySQL applies these left to right: check the old count before raising it
        await db.execute(sql`
          UPDATE ${ADMIN_LOGINS} SET
            locked_until = IF(failed_attempts + 1 >= ${MAX_ATTEMPTS}, DATE_ADD(NOW(), INTERVAL ${sql.raw(String(LOCK_MINUTES))} MINUTE), locked_until),
            failed_attempts = IF(failed_attempts + 1 >= ${MAX_ATTEMPTS}, 0, failed_attempts + 1)
          WHERE id = ${login.id}`);
      }
      return NextResponse.json({ message: "Wrong email or password" }, { status: 401 });
    }

    await db
      .update(ADMIN_LOGINS)
      .set({ failed_attempts: 0, locked_until: null, last_login_at: sql`NOW()` })
      .where(eq(ADMIN_LOGINS.id, login.id));

    const response = NextResponse.json({ admin: { name: login.name, email: login.email } });
    setAdminCookie(response, login);
    return response;
  } catch (error) {
    console.error("Admin login failed:", error);
    return NextResponse.json({ message: "Could not log in. Please try again." }, { status: 500 });
  }
}
