// app/api/complaints/[id]/status/route.js
import { NextResponse } from 'next/server';
import { db } from '@/utils';
import { USER_COMPLAINT_POSTS } from '@/utils/schema/complaints_schema';
import { eq } from 'drizzle-orm';
import { getUserId, toId } from '@/lib/session';
import { getComplaintAccess } from '@/lib/permissions/complaints';

export async function PATCH(request, props) {
  const params = await props.params;
  try {
    const { id } = params;
    const { status } = await request.json();

    // ✅ Validate ID
    if (!id) {
      return NextResponse.json({ error: 'Complaint ID is required' }, { status: 400 });
    }

    // Only someone who runs the service center may change the status
    const userId = getUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const access = await getComplaintAccess(toId(id), userId);
    if (!access) {
      return NextResponse.json({ error: 'Complaint not found' }, { status: 404 });
    }
    if (!access.isServiceCenter) {
      return NextResponse.json({ error: 'Only the service center can do this' }, { status: 403 });
    }

    // ✅ Validate status
    const validStatuses = ['pending', 'in_progress', 'completed', 'rejected'];
    if (!validStatuses.includes(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }

    // ✅ Build update data
    const updateData = {
      status,
      completed_at: status === 'completed' ? new Date() : null,
    };

    // ✅ When status is set to completed, reset user confirmation to pending
    if (status === 'completed') {
      updateData.user_confirmation_status = 'pending';
      updateData.user_confirmed_at = null;
    }

    // ✅ If changing from completed to any other status, reset user confirmation
    if (status !== 'completed') {
      updateData.user_confirmation_status = 'pending';
      updateData.user_confirmed_at = null;
    }

    // ✅ Update database
    const [result] = await db
      .update(USER_COMPLAINT_POSTS)
      .set(updateData)
      .where(eq(USER_COMPLAINT_POSTS.post_id, parseInt(id)))
      .execute();

    if (result.affectedRows === 0) {
      return NextResponse.json({ error: 'Complaint not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      message: `Complaint status updated to '${status}'${status === 'completed' ? ' - awaiting user confirmation' : ''}`,
    });
  } catch (error) {
    console.error('Error updating complaint status:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}