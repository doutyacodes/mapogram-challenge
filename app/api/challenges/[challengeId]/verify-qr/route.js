// POST /api/challenges/:challengeId/verify-qr { qr_code } - is this the QR code of the challenge?
// Used where the scan is followed by an upload; completing checks the code again.
import { NextResponse } from "next/server";
import { checkQrText } from "@/lib/challengeQr";
import { getUserId, toId } from "@/lib/session";

export async function POST(req, { params }) {
  const challengeId = toId((await params).challengeId);
  if (!challengeId) return NextResponse.json({ message: "Invalid challenge id" }, { status: 400 });
  if (!getUserId(req)) {
    return NextResponse.json({ message: "Log in to complete challenges and earn points" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => null);
    const problem = await checkQrText(challengeId, body?.qr_code);
    if (problem) return NextResponse.json({ message: problem.error }, { status: problem.code });
    return NextResponse.json({ valid: true });
  } catch (error) {
    console.error("POST /api/challenges/:id/verify-qr failed:", error);
    return NextResponse.json({ message: "Could not check the QR code" }, { status: 500 });
  }
}
