// PATCH /api/centers/issues/:id/assign - a center admin assigns an issue to a member
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/utils';
import { USER_POST_ISSUE_DETAILS } from '@/utils/schema/centers_schema';
import { authorizeIssue, centerRole } from '@/lib/permissions/issues';
import { toId } from '@/lib/session';

export async function PATCH(request, props) {
  try {
    const access = await authorizeIssue(request, await props.params, ({ isAdmin }) => isAdmin);
    if (access.response) return access.response;

    const { assigned_to_user_id } = await request.json();
    const assigneeId = toId(assigned_to_user_id);
    if (!assigneeId || !(await centerRole(assigneeId, access.issue.page_id))) {
      return NextResponse.json({ error: 'Choose a member of this center' }, { status: 400 });
    }

    await db
      .update(USER_POST_ISSUE_DETAILS)
      .set({
        assigned_to_user_id: assigneeId,
        assigned_by_user_id: access.userId,
        self_assigned: false,
        updated_at: new Date(),
      })
      .where(eq(USER_POST_ISSUE_DETAILS.post_id, access.postId));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error assigning user:', error);
    return NextResponse.json({ error: 'Failed to assign user' }, { status: 500 });
  }
}
