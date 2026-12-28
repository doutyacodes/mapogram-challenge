// ============================================
// /api/admin/add-user-to-community/route.js
// ============================================
import { db } from "@/utils";
import { COMMUNITIES, COMMUNITY_TYPE_ROLES, USER_COMMUNITY_FOLLOW } from "@/utils/schema/community_schema";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { requireOfficialAdmin } from "@/lib/permissions/admin";


export async function POST(req) {
  try {
    const admin = await requireOfficialAdmin(req);
    if (admin.response) return admin.response;

    const body = await req.json();
    const { userId, communityId, roleId } = body;

    // Validation
    if (!userId || !communityId || !roleId) {
      return NextResponse.json(
        { message: "User ID, Community ID, and Role ID are required" },
        { status: 400 }
      );
    }

    // Official admins manage the communities they created; super admins manage all
    const [community] = await db
      .select({ created_by: COMMUNITIES.created_by, community_type_id: COMMUNITIES.community_type_id })
      .from(COMMUNITIES)
      .where(eq(COMMUNITIES.id, communityId))
      .limit(1);
    if (!community) {
      return NextResponse.json({ message: "Community not found" }, { status: 404 });
    }
    if (admin.role !== "super_admin" && community.created_by !== admin.userId) {
      return NextResponse.json({ message: "You can only add users to communities you created" }, { status: 403 });
    }

    const [role] = await db
      .select({ id: COMMUNITY_TYPE_ROLES.id })
      .from(COMMUNITY_TYPE_ROLES)
      .where(
        and(
          eq(COMMUNITY_TYPE_ROLES.id, roleId),
          eq(COMMUNITY_TYPE_ROLES.community_type_id, community.community_type_id)
        )
      )
      .limit(1);
    if (!role) {
      return NextResponse.json({ message: "That role does not belong to this community" }, { status: 400 });
    }

    // Check if user is already in the community
    const existingFollow = await db
      .select()
      .from(USER_COMMUNITY_FOLLOW)
      .where(
        and(
          eq(USER_COMMUNITY_FOLLOW.user_id, userId),
          eq(USER_COMMUNITY_FOLLOW.community_id, communityId)
        )
      )
      .limit(1);

    if (existingFollow.length > 0) {
      return NextResponse.json(
        { message: "User is already in this community" },
        { status: 409 }
      );
    }

    // Add user to community with the specified role
    await db.insert(USER_COMMUNITY_FOLLOW).values({
      user_id: userId,
      community_id: communityId,
      community_role_id: roleId,
      status: 'approved', // Official users are auto-approved
      invited_by: null, // Admin-assigned, not invited
    });

    return NextResponse.json(
      {
        message: "User successfully added to community",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error adding user to community:", error);
    return NextResponse.json(
      { message: "Internal server error", details: error.message },
      { status: 500 }
    );
  }
}