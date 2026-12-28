// PATCH /api/centers/issues/:id/assign-self - a staff member takes an unassigned issue
import { NextResponse } from 'next/server';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '@/utils';
import { USER_POST_ISSUE_DETAILS } from '@/utils/schema/centers_schema';
import { authorizeIssue } from '@/lib/permissions/issues';

export async function PATCH(request, props) {
  try {
    const access = await authorizeIssue(
      request,
      await props.params,
      ({ role, isAdmin }) => role !== null && !isAdmin && role.toLowerCase() !== 'member'
    );
    if (access.response) return access.response;

    const [result] = await db
      .update(USER_POST_ISSUE_DETAILS)
      .set({ assigned_to_user_id: access.userId, self_assigned: true, updated_at: new Date() })
      .where(
        and(eq(USER_POST_ISSUE_DETAILS.post_id, access.postId), isNull(USER_POST_ISSUE_DETAILS.assigned_to_user_id))
      );
    if (!result.affectedRows) {
      return NextResponse.json({ error: 'This issue is already assigned' }, { status: 409 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error self-assigning issue:', error);
    return NextResponse.json({ error: 'Failed to self-assign issue' }, { status: 500 });
  }
}
