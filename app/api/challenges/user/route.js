// /api/challenges/user - the signed-in user's challenges
//   GET  -> [{ user_challenge, challenge }]
//   POST { challenge_id, status, ...proof } -> accept / complete a challenge
//
// Completing needs proof, checked on the server (utils/challengePages.js):
//   latitude, longitude                where the user is: must be near the place
//   qr_code                            text of the QR code there, or
//   media_url, media_type              an uploaded photo / video
//
// The user comes from the user_token cookie.
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/utils";
import { CHALLENGES, PAGES, PAGE_TYPES, USER_CHALLENGES } from "@/utils/schema/schema";
import {
  PROGRESS_STATUSES,
  PUBLIC_CHALLENGE_COLUMNS,
  getUserId,
  recordProgress,
  toId,
  verificationMethod,
} from "@/utils/challengePages";

// Uploads live on our own upload server; links to anywhere else are not accepted
function uploadedUrl(value) {
  try {
    const url = new URL(String(value));
    const ours = url.protocol === "https:" && (url.hostname === "wowfy.in" || url.hostname === "www.wowfy.in");
    return ours && url.href.length <= 255 ? url.href : null;
  } catch {
    return null;
  }
}

function position(latitude, longitude) {
  if (latitude == null || longitude == null || latitude === "" || longitude === "") return null;
  const [lat, lng] = [Number(latitude), Number(longitude)];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

export async function GET(req) {
  const userId = getUserId(req);
  if (!userId) return NextResponse.json({ success: true, data: [] });

  try {
    const results = await db
      .select({ user_challenge: USER_CHALLENGES, challenge: PUBLIC_CHALLENGE_COLUMNS, page_category: PAGE_TYPES.category })
      .from(USER_CHALLENGES)
      .innerJoin(CHALLENGES, eq(USER_CHALLENGES.challenge_id, CHALLENGES.id))
      .leftJoin(PAGES, eq(PAGES.id, CHALLENGES.page_id))
      .leftJoin(PAGE_TYPES, eq(PAGE_TYPES.id, PAGES.page_type_id))
      .where(eq(USER_CHALLENGES.user_id, userId));

    const data = results.map(({ user_challenge, challenge, page_category }) => ({
      user_challenge,
      challenge: { ...challenge, verification: verificationMethod(challenge, page_category) },
    }));
    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error("GET user_challenges error:", error);
    return NextResponse.json({ success: false, message: "Server error" }, { status: 500 });
  }
}

export async function POST(req) {
  const userId = getUserId(req);
  if (!userId) {
    return NextResponse.json({ success: false, message: "Sign in to save your progress" }, { status: 401 });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Invalid JSON body" }, { status: 400 });
  }

  const challengeId = toId(body?.challenge_id);
  const status = body?.status;
  if (!challengeId || !PROGRESS_STATUSES.includes(status)) {
    return NextResponse.json(
      { success: false, message: `challenge_id and status (${PROGRESS_STATUSES.join(", ")}) are required` },
      { status: 400 }
    );
  }

  const proof = {
    qrCode: body.qr_code,
    mediaUrl: body.media_url ? uploadedUrl(body.media_url) : null,
    mediaType: body.media_type,
    location: position(body.latitude, body.longitude),
  };

  try {
    const result = await recordProgress(userId, challengeId, status, proof);
    if (result.error) {
      return NextResponse.json({ success: false, message: result.error }, { status: result.code });
    }
    return NextResponse.json({ success: true, message: `Challenge ${result.status} successfully.`, ...result });
  } catch (error) {
    console.error("POST user_challenges error:", error);
    return NextResponse.json({ success: false, message: "Server error" }, { status: 500 });
  }
}
