// PATCH /api/admin/challenges/:id
//   { is_active } alone switches the challenge on or off; the full form saves an edit
import { NextResponse } from "next/server";
import { withSuperAdmin } from "@/lib/adminSession";
import { getChallenge, readChallengeForm, setChallengeActive, updateChallenge } from "@/lib/admin/challenges";
import { toId } from "@/lib/session";

export const PATCH = withSuperAdmin(async (req, { params }) => {
  const id = toId(params.id);
  const current = id && (await getChallenge(id));
  if (!current) return NextResponse.json({ message: "Challenge not found" }, { status: 404 });

  const body = (await req.json().catch(() => null)) || {};
  const keys = Object.keys(body);
  if (keys.length === 1 && typeof body.is_active === "boolean") {
    return NextResponse.json({ challenge: await setChallengeActive(id, body.is_active) });
  }

  const form = await readChallengeForm(body);
  if (form.errors) {
    return NextResponse.json({ message: "Please check the highlighted fields", errors: form.errors }, { status: 400 });
  }
  return NextResponse.json({ challenge: await updateChallenge(current, form) });
});
