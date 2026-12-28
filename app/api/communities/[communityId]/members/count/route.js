// GET /api/communities/:id/members/count - approved people in a community.
// Someone who both follows a community and is a member of it counts once.
import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { union } from 'drizzle-orm/mysql-core';
import { db } from '@/utils';
import { COMMUNITY_MEMBERS, USER_COMMUNITY_FOLLOW } from '@/utils/schema/community_schema';
import { toId } from '@/lib/session';

export async function GET(req, { params }) {
  const communityId = toId((await params).communityId);
  if (!communityId) return NextResponse.json({ message: 'Invalid community id' }, { status: 400 });

  try {
    const people = await union(
      db
        .select({ user_id: USER_COMMUNITY_FOLLOW.user_id })
        .from(USER_COMMUNITY_FOLLOW)
        .where(and(eq(USER_COMMUNITY_FOLLOW.community_id, communityId), eq(USER_COMMUNITY_FOLLOW.status, 'approved'))),
      db
        .select({ user_id: COMMUNITY_MEMBERS.user_id })
        .from(COMMUNITY_MEMBERS)
        .where(and(eq(COMMUNITY_MEMBERS.community_id, communityId), eq(COMMUNITY_MEMBERS.is_approved, true)))
    );
    return NextResponse.json({ count: people.length });
  } catch (error) {
    console.error('Error counting community members:', error);
    return NextResponse.json({ message: 'Failed to count members' }, { status: 500 });
  }
}
