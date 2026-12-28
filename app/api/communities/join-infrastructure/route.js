// POST /api/communities/join-infrastructure { communityId } - ask to join an
// infrastructure community. Open ones let people in at once; the rest wait for an admin.
import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/utils';
import { COMMUNITIES, COMMUNITY_MEMBERS, COMMUNITY_ROLES, COMMUNITY_TYPES } from '@/utils/schema/community_schema';
import { getUserId, toId } from '@/lib/session';

const statusOf = (isApproved) => (isApproved ? 'approved' : 'pending');

export async function POST(req) {
  const userId = getUserId(req);
  if (!userId) return NextResponse.json({ message: 'Please log in to join' }, { status: 401 });

  const body = await req.json().catch(() => null);
  const communityId = toId(body?.communityId);
  if (!communityId) return NextResponse.json({ message: 'Community ID is required' }, { status: 400 });

  try {
    const [community] = await db
      .select({ is_open: COMMUNITIES.is_open, type: COMMUNITY_TYPES.name })
      .from(COMMUNITIES)
      .innerJoin(COMMUNITY_TYPES, eq(COMMUNITY_TYPES.id, COMMUNITIES.community_type_id))
      .where(eq(COMMUNITIES.id, communityId))
      .limit(1);
    if (!community) return NextResponse.json({ message: 'Community not found' }, { status: 404 });
    if (community.type !== 'Infrastructure') {
      return NextResponse.json({ message: 'This is not an infrastructure community' }, { status: 400 });
    }

    const membership = and(eq(COMMUNITY_MEMBERS.community_id, communityId), eq(COMMUNITY_MEMBERS.user_id, userId));
    const [existing] = await db
      .select({ is_approved: COMMUNITY_MEMBERS.is_approved })
      .from(COMMUNITY_MEMBERS)
      .where(membership)
      .limit(1);
    if (existing) return NextResponse.json({ success: true, status: statusOf(existing.is_approved) });

    const [role] = await db
      .select({ id: COMMUNITY_ROLES.id })
      .from(COMMUNITY_ROLES)
      .where(and(eq(COMMUNITY_ROLES.community_id, communityId), eq(COMMUNITY_ROLES.name, 'Member')))
      .limit(1);
    if (!role) return NextResponse.json({ message: 'This community has no Member role yet' }, { status: 409 });

    const isApproved = Boolean(community.is_open);
    await db
      .insert(COMMUNITY_MEMBERS)
      .values({ community_id: communityId, user_id: userId, role_id: role.id, is_approved: isApproved, added_by: null });
    return NextResponse.json({ success: true, status: statusOf(isApproved) }, { status: 201 });
  } catch (error) {
    console.error('Error joining infrastructure community:', error);
    return NextResponse.json({ message: 'Failed to send join request' }, { status: 500 });
  }
}
