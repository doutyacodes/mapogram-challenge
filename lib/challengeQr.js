// QR codes that prove someone is at a challenge's location. Server-only.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/utils";
import { CHALLENGE_QR_CODES } from "@/utils/schema/schema";

const PREFIX = "MAPOGRAM";
const newCode = () => randomBytes(16).toString("hex");

/** The text inside the printed QR code. */
export const qrText = (challengeId, code) => `${PREFIX}:${challengeId}:${code}`;

const findCode = async (challengeId, tx = db) =>
  (await tx.select().from(CHALLENGE_QR_CODES).where(eq(CHALLENGE_QR_CODES.challenge_id, challengeId)).limit(1))[0];

/** The challenge's QR text; makes a code the first time it is asked for. */
export async function getOrCreateQrText(challengeId, adminUserId, tx = db) {
  let row = await findCode(challengeId, tx);
  if (!row) {
    // Two admins asking at once: the first code wins
    await tx
      .insert(CHALLENGE_QR_CODES)
      .ignore()
      .values({ challenge_id: challengeId, code: newCode(), created_by: adminUserId });
    row = await findCode(challengeId, tx);
  }
  return qrText(challengeId, row.code);
}

/** Make a new code. Printouts of the old one stop working. */
export async function replaceQrText(challengeId, adminUserId) {
  const code = newCode();
  await db
    .insert(CHALLENGE_QR_CODES)
    .values({ challenge_id: challengeId, code, created_by: adminUserId })
    .onDuplicateKeyUpdate({ set: { code, created_by: adminUserId, created_at: new Date() } });
  return qrText(challengeId, code);
}

/** Check scanned text. Returns null when it is right, otherwise { error, code } for the reply. */
export async function checkQrText(challengeId, scanned, tx = db) {
  if (typeof scanned !== "string" || !scanned) {
    return { error: "Scan the QR code at the location to complete this", code: 400 };
  }
  const row = await findCode(challengeId, tx);
  if (!row) return { error: "This challenge does not have a QR code yet. Please try again later.", code: 409 };

  const expected = Buffer.from(qrText(challengeId, row.code));
  const actual = Buffer.from(scanned.trim());
  const matches = expected.length === actual.length && timingSafeEqual(expected, actual);
  return matches ? null : { error: "This QR code is not for this challenge", code: 403 };
}
