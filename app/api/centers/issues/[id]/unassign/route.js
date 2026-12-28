// PATCH /api/centers/issues/:id/unassign - a center admin removes the assigned person
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/utils';
import { USER_POST_ISSUE_DETAILS } from '@/utils/schema/centers_schema';
import { authorizeIssue } from '@/lib/permissions/issues';

export async function PATCH(request, props) {
  try {
    const access = await authorizeIssue(request, await props.params, ({ isAdmin }) => isAdmin);
    if (access.response) return access.response;

    await db
      .update(USER_POST_ISSUE_DETAILS)
      .set({ assigned_to_user_id: null, assigned_by_user_id: null, self_assigned: false, updated_at: new Date() })
      .where(eq(USER_POST_ISSUE_DETAILS.post_id, access.postId));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error unassigning user:', error);
    return NextResponse.json({ error: 'Failed to unassign user' }, { status: 500 });
  }
}
