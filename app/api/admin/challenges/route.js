// /api/admin/challenges
//   GET ?page_id&district_id&category&status&added&search&page -> one screen of challenges
//   POST { ...form } -> create a challenge; created_by is the signed-in admin
import { NextResponse } from "next/server";
import { withSuperAdmin } from "@/lib/adminSession";
import { createChallenge, listChallenges, readChallengeForm } from "@/lib/admin/challenges";

export const GET = withSuperAdmin(async (req) =>
  NextResponse.json(await listChallenges(new URL(req.url).searchParams))
);

export const POST = withSuperAdmin(async (req, { admin }) => {
  const body = await req.json().catch(() => null);
  const form = await readChallengeForm(body || {});
  if (form.errors) {
    return NextResponse.json({ message: "Please check the highlighted fields", errors: form.errors }, { status: 400 });
  }
  return NextResponse.json({ challenge: await createChallenge(form, admin.user_id) }, { status: 201 });
});
