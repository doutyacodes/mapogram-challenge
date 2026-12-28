// PATCH /api/centers/issues/:id/confirm - the person who reported it accepts or rejects the fix
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/utils';
import { USER_POST_ISSUE_DETAILS } from '@/utils/schema/centers_schema';
import { authorizeIssue } from '@/lib/permissions/issues';

export async function PATCH(request, props) {
  try {
    const access = await authorizeIssue(request, await props.params, ({ isOwner }) => isOwner);
    if (access.response) return access.response;

    if (access.issue.status !== 'completed') {
      return NextResponse.json({ error: 'The issue is not marked completed yet' }, { status: 409 });
    }

    const { confirmed } = await request.json();
    const now = new Date();
    await db
      .update(USER_POST_ISSUE_DETAILS)
      .set({
        user_confirmed_at: now,
        updated_at: now,
        user_confirmation_status: confirmed ? 'confirmed' : 'rejected',
        ...(confirmed ? {} : { status: 'in_progress' }), // rejected: back to work
      })
      .where(eq(USER_POST_ISSUE_DETAILS.post_id, access.postId));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error confirming issue:', error);
    return NextResponse.json({ error: 'Failed to confirm issue' }, { status: 500 });
  }
}
