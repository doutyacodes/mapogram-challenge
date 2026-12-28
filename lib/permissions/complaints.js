// Who may see and change complaints. Server-only.
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/utils";
import { PAGES, ROLES, USERS, USER_POSTS } from "@/utils/schema/schema";
import { USER_COMPLAINT_POSTS } from "@/utils/schema/complaints_schema";
import {
  COMMUNITY_POSTS,
  COMPLAINT_DEPARTMENTS,
  DEPARTMENT_ROLE_MAP,
  USER_COMMUNITY_FOLLOW,
  USER_COMPLAINT_DETAILS,
} from "@/utils/schema/community_schema";
import { isUserPageAdmin } from "@/lib/permissions/page-permissions";

/**
 * A product complaint and what this user is to it: the person who reported it
 * (isOwner), or someone who runs the service center it was sent to (isServiceCenter).
 */
export async function getComplaintAccess(postId, userId) {
  const [complaint] = await db
    .select({
      creator_id: USER_POSTS.creator_id,
      creator_type: USER_POSTS.creator_type,
      service_center_page_id: USER_COMPLAINT_POSTS.service_center_page_id,
      page_owner_id: PAGES.user_id,
      status: USER_COMPLAINT_POSTS.status,
    })
    .from(USER_COMPLAINT_POSTS)
    .innerJoin(USER_POSTS, eq(USER_POSTS.id, USER_COMPLAINT_POSTS.post_id))
    .leftJoin(PAGES, eq(PAGES.id, USER_COMPLAINT_POSTS.service_center_page_id))
    .where(eq(USER_COMPLAINT_POSTS.post_id, postId))
    .limit(1);
  if (!complaint) return null;

  const isOwner = complaint.creator_type === "user" && complaint.creator_id === userId;
  const isServiceCenter =
    Boolean(complaint.service_center_page_id) &&
    (complaint.page_owner_id === userId || (await isUserPageAdmin(userId, complaint.service_center_page_id)));
  return { complaint, isOwner, isServiceCenter };
}

/**
 * City complaints: only an official user whose role in that community belongs to one of
 * the complaint's departments may change the status (same rule as can_update_status).
 * Returns null when the complaint does not exist, otherwise true / false.
 */
export async function canUpdateCityComplaint(complaintId, userId) {
  const [complaint] = await db
    .select({ community_id: COMMUNITY_POSTS.community_id })
    .from(USER_COMPLAINT_DETAILS)
    .innerJoin(COMMUNITY_POSTS, eq(COMMUNITY_POSTS.id, USER_COMPLAINT_DETAILS.post_id))
    .where(eq(USER_COMPLAINT_DETAILS.id, complaintId))
    .limit(1);
  if (!complaint) return null;

  const [official] = await db
    .select({ community_role_id: USER_COMMUNITY_FOLLOW.community_role_id })
    .from(USER_COMMUNITY_FOLLOW)
    .innerJoin(USERS, eq(USERS.id, USER_COMMUNITY_FOLLOW.user_id))
    .innerJoin(ROLES, eq(ROLES.id, USERS.role_id))
    .where(
      and(
        eq(USER_COMMUNITY_FOLLOW.user_id, userId),
        eq(USER_COMMUNITY_FOLLOW.community_id, complaint.community_id),
        eq(USER_COMMUNITY_FOLLOW.status, "approved"),
        eq(ROLES.name, "official_user")
      )
    )
    .limit(1);
  if (!official?.community_role_id) return false;

  const departments = await db
    .select({ id: COMPLAINT_DEPARTMENTS.department_id })
    .from(COMPLAINT_DEPARTMENTS)
    .where(eq(COMPLAINT_DEPARTMENTS.complaint_id, complaintId));
  if (!departments.length) return false;

  const [match] = await db
    .select({ id: DEPARTMENT_ROLE_MAP.id })
    .from(DEPARTMENT_ROLE_MAP)
    .where(
      and(
        eq(DEPARTMENT_ROLE_MAP.community_role_id, official.community_role_id),
        inArray(DEPARTMENT_ROLE_MAP.department_id, departments.map((d) => d.id))
      )
    )
    .limit(1);
  return Boolean(match);
}
