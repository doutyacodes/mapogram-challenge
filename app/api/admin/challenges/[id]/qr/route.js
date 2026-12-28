// /api/admin/challenges/:id/qr - the text to print as this challenge's QR code
//   GET  -> the current code (made on first use)
//   POST -> a new code; printouts of the old one stop working
import { NextResponse } from "next/server";
import { withSuperAdmin } from "@/lib/adminSession";
import { getChallenge } from "@/lib/admin/challenges";
import { getOrCreateQrText, replaceQrText } from "@/lib/challengeQr";
import { toId } from "@/lib/session";

const qrRoute = (makeText) =>
  withSuperAdmin(async (req, { params, admin }) => {
    const id = toId(params.id);
    if (!id || !(await getChallenge(id))) {
      return NextResponse.json({ message: "Challenge not found" }, { status: 404 });
    }
    return NextResponse.json({ text: await makeText(id, admin.user_id) }, { headers: { "Cache-Control": "no-store" } });
  });

export const GET = qrRoute(getOrCreateQrText);
export const POST = qrRoute(replaceQrText);
