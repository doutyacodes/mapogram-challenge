// PATCH /api/centers/issues/:id/status - a center admin or the assigned person moves it along
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/utils';
import { USER_POST_ISSUE_DETAILS } from '@/utils/schema/centers_schema';
import { authorizeIssue } from '@/lib/permissions/issues';

const STATUSES = ['pending', 'in_progress', 'completed'];

export async function PATCH(request, props) {
  try {
    const access = await authorizeIssue(
      request,
      await props.params,
      ({ isAdmin, isAssignee }) => isAdmin || isAssignee
    );
    if (access.response) return access.response;

    const { status } = await request.json();
    if (!STATUSES.includes(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }

    await db
      .update(USER_POST_ISSUE_DETAILS)
      .set({ status, updated_at: new Date() })
      .where(eq(USER_POST_ISSUE_DETAILS.post_id, access.postId));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error updating issue status:', error);
    return NextResponse.json({ error: 'Failed to update status' }, { status: 500 });
  }
}
