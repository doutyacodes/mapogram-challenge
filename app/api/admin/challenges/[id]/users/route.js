// GET /api/admin/challenges/:id/users ?status=in_progress|completed|failed &page
// - who attempted a challenge, and how far they got
import { NextResponse } from "next/server";
import { withSuperAdmin } from "@/lib/adminSession";
import { getChallenge } from "@/lib/admin/challenges";
import { listChallengeUsers } from "@/lib/admin/progress";
import { toId } from "@/lib/session";

export const GET = withSuperAdmin(async (req, { params }) => {
  const id = toId(params.id);
  const challenge = id && (await getChallenge(id));
  if (!challenge) return NextResponse.json({ message: "Challenge not found" }, { status: 404 });
  const list = await listChallengeUsers(id, new URL(req.url).searchParams);
  return NextResponse.json({ progress: challenge.progress, ...list });
});
