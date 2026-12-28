import { NextResponse } from "next/server";
import { db } from "@/utils";
import { USER_COMPLAINT_DETAILS, COMPLAINT_STATUS_LOGS } from "@/utils/schema/community_schema";
import { eq } from "drizzle-orm";
import { getUserId, toId } from "@/lib/session";
import { canUpdateCityComplaint } from "@/lib/permissions/complaints";

// Statuses an official can set (complaint_status_logs.new_status)
const STATUSES = ["acknowledged", "in_progress", "resolved", "rejected"];

export async function POST(req) {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    // ✅ Parse request body
    const body = await req.json();
    const { complaint_id, post_id, new_status, remarks } = body;

    // ✅ Validate inputs
    if (!complaint_id || !new_status) {
      return NextResponse.json(
        { message: "Missing required fields: complaint_id or new_status" },
        { status: 400 }
      );
    }
    if (!STATUSES.includes(new_status)) {
      return NextResponse.json({ message: "Invalid status" }, { status: 400 });
    }

    const allowed = await canUpdateCityComplaint(toId(complaint_id), userId);
    if (allowed === null) {
      return NextResponse.json({ message: "Complaint not found" }, { status: 404 });
    }
    if (!allowed) {
      return NextResponse.json({ message: "Only an official of the assigned department can do this" }, { status: 403 });
    }

    // ✅ Perform transaction
    await db.transaction(async (tx) => {
      // 1️⃣ Update complaint status
      await tx
        .update(USER_COMPLAINT_DETAILS)
        .set({
          status: new_status,
          updated_at: new Date(),
        })
        .where(eq(USER_COMPLAINT_DETAILS.id, complaint_id));

      // 2️⃣ Insert into status logs
      await tx.insert(COMPLAINT_STATUS_LOGS).values({
        complaint_id,
        post_id: post_id || null, // optional if you want to log which post
        updated_by: userId,
        new_status,
        remarks: remarks || null,
        updated_at: new Date(),
      });
    });

    return NextResponse.json(
      {
        success: true,
        message: "Complaint status updated successfully",
        data: {
          complaint_id,
          new_status,
          updated_by: userId,
          updated_at: new Date(),
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("❌ Error updating complaint status:", error);
    return NextResponse.json(
      { message: "Internal server error", error: error.message },
      { status: 500 }
    );
  }
}
