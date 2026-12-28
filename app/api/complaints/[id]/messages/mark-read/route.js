// /app/api/complaints/[id]/messages/mark-read/route.js
import { NextResponse } from "next/server";
import { db } from "@/utils";
import { POST_CHAT_MESSAGES } from "@/utils/schema/schema";
import { getUserId, toId } from "@/lib/session";
import { getComplaintAccess } from "@/lib/permissions/complaints";
import { eq, and } from "drizzle-orm";

// PATCH - Mark messages as read
export async function PATCH(req, props) {
  const params = await props.params;
  try {
    const { id } = params;
    
    // Get user from token
    const userId = getUserId(req);
    if (!userId) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    // Get userType from query params
    const { searchParams } = new URL(req.url);
    const userType = searchParams.get('userType') || 'user';

    // The person who reported it, or someone who runs the service center it was sent to
    const access = await getComplaintAccess(toId(id), userId);
    if (!access) {
      return NextResponse.json({ message: "Post not found" }, { status: 404 });
    }
    if (!(userType === 'page' ? access.isServiceCenter : access.isOwner)) {
      return NextResponse.json({ message: "Access denied" }, { status: 403 });
    }

    // Mark messages as read based on user type
    if (userType === 'user') {
      // Mark messages from service center as read by user
      await db
        .update(POST_CHAT_MESSAGES)
        .set({ is_read_by_user: true })
        .where(
          and(
            eq(POST_CHAT_MESSAGES.post_id, parseInt(id)),
            eq(POST_CHAT_MESSAGES.sender_type, 'service_center')
          )
        );
    } else if (userType === 'page') {
      // Mark messages from user as read by admin
      await db
        .update(POST_CHAT_MESSAGES)
        .set({ is_read_by_admin: true })
        .where(
          and(
            eq(POST_CHAT_MESSAGES.post_id, parseInt(id)),
            eq(POST_CHAT_MESSAGES.sender_type, 'user')
          )
        );
    }

    return NextResponse.json({
      success: true,
      message: "Messages marked as read",
    });
  } catch (error) {
    console.error("❌ Error marking messages as read:", error);
    return NextResponse.json(
      { message: "Internal server error", error: error.message },
      { status: 500 }
    );
  }
}