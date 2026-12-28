// Who may change an issue reported in a center (user_post_issue_details).
// The rules match the buttons InfrastructureMapCard shows.
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/utils";
import { PAGE_MEMBERS, PAGE_ROLES, USER_POSTS } from "@/utils/schema/schema";
import { USER_POST_ISSUE_DETAILS } from "@/utils/schema/centers_schema";
import { getUserId, toId } from "@/lib/session";

/** Role name of an approved member of a center, or null. */
export async function centerRole(userId, pageId) {
  if (!userId || !pageId) return null;
  const [row] = await db
    .select({ role: PAGE_ROLES.name })
    .from(PAGE_MEMBERS)
    .innerJoin(PAGE_ROLES, eq(PAGE_ROLES.id, PAGE_MEMBERS.role_id))
    .where(
      and(eq(PAGE_MEMBERS.page_id, pageId), eq(PAGE_MEMBERS.user_id, userId), eq(PAGE_MEMBERS.is_approved, true))
    )
    .limit(1);
  return row?.role ?? null;
}

const fail = (error, status) => ({ response: NextResponse.json({ success: false, error, message: error }, { status }) });

/**
 * Load the issue behind /api/centers/issues/:id and check the caller with `allowed`.
 * `allowed` gets { userId, role, isAdmin, isOwner, isAssignee, issue }.
 */
export async function authorizeIssue(request, params, allowed) {
  const userId = getUserId(request);
  if (!userId) return fail("Authentication required", 401);

  const postId = toId(params.id);
  if (!postId) return fail("Invalid issue id", 400);

  const [issue] = await db
    .select({
      page_id: USER_POSTS.page_id,
      creator_id: USER_POSTS.creator_id,
      creator_type: USER_POSTS.creator_type,
      status: USER_POST_ISSUE_DETAILS.status,
      assigned_to: USER_POST_ISSUE_DETAILS.assigned_to_user_id,
    })
    .from(USER_POST_ISSUE_DETAILS)
    .innerJoin(USER_POSTS, eq(USER_POSTS.id, USER_POST_ISSUE_DETAILS.post_id))
    .where(eq(USER_POST_ISSUE_DETAILS.post_id, postId))
    .limit(1);
  if (!issue) return fail("Issue not found", 404);

  const role = await centerRole(userId, issue.page_id);
  const caller = {
    userId,
    role,
    issue,
    isAdmin: role?.toLowerCase() === "admin",
    isOwner: issue.creator_type === "user" && issue.creator_id === userId,
    isAssignee: role !== null && issue.assigned_to === userId,
  };
  if (!allowed(caller)) return fail("You are not allowed to do this", 403);
  return { postId, ...caller };
}
