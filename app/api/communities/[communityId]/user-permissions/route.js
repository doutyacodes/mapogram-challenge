// GET /api/communities/:id/user-permissions - the signed-in user's role in a community.
// The user always comes from the login cookie; a userId in the address is ignored.
import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/utils';
import {
  COMMUNITIES,
  COMMUNITY_MEMBERS,
  COMMUNITY_MODERATORS,
  COMMUNITY_ROLES,
  COMMUNITY_TYPE_ROLES,
  USER_COMMUNITY_FOLLOW,
} from '@/utils/schema/community_schema';
import { getUserId, toId } from '@/lib/session';

export async function GET(req, { params }) {
  const communityId = toId((await params).communityId);
  if (!communityId) return NextResponse.json({ message: 'Invalid community id' }, { status: 400 });

  const userId = getUserId(req);
  if (!userId) return NextResponse.json({ role: null, isOwner: false, isModerator: false });

  try {
    const [community] = await db
      .select({ created_by: COMMUNITIES.created_by })
      .from(COMMUNITIES)
      .where(eq(COMMUNITIES.id, communityId))
      .limit(1);
    if (!community) return NextResponse.json({ message: 'Community not found' }, { status: 404 });

    const [[moderator], [member], [follower]] = await Promise.all([
      db
        .select({ id: COMMUNITY_MODERATORS.id })
        .from(COMMUNITY_MODERATORS)
        .where(and(eq(COMMUNITY_MODERATORS.community_id, communityId), eq(COMMUNITY_MODERATORS.user_id, userId)))
        .limit(1),
      db
        .select({ role_name: COMMUNITY_ROLES.name })
        .from(COMMUNITY_MEMBERS)
        .innerJoin(COMMUNITY_ROLES, eq(COMMUNITY_ROLES.id, COMMUNITY_MEMBERS.role_id))
        .where(
          and(
            eq(COMMUNITY_MEMBERS.community_id, communityId),
            eq(COMMUNITY_MEMBERS.user_id, userId),
            eq(COMMUNITY_MEMBERS.is_approved, true)
          )
        )
        .limit(1),
      db
        .select({ role_name: COMMUNITY_TYPE_ROLES.role_name })
        .from(USER_COMMUNITY_FOLLOW)
        .innerJoin(COMMUNITY_TYPE_ROLES, eq(COMMUNITY_TYPE_ROLES.id, USER_COMMUNITY_FOLLOW.community_role_id))
        .where(
          and(
            eq(USER_COMMUNITY_FOLLOW.community_id, communityId),
            eq(USER_COMMUNITY_FOLLOW.user_id, userId),
            eq(USER_COMMUNITY_FOLLOW.status, 'approved')
          )
        )
        .limit(1),
    ]);

    return NextResponse.json({
      role: member ?? follower ?? null,
      isOwner: community.created_by === userId,
      isModerator: Boolean(moderator),
    });
  } catch (error) {
    console.error('Error loading community permissions:', error);
    return NextResponse.json({ message: 'Failed to load permissions' }, { status: 500 });
  }
}
