// How users are doing on challenges, for the admin panel. Server-only.
//
// Attempted   = accepted the challenge, whatever happened next
// In progress = accepted, not finished yet
// Completed   = proof was checked and the points were given
//
// Someone can have more than one row for a challenge (older data), so every number counts
// people, using their best result: completed, then in progress, then failed.
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/utils";
import { CHALLENGES, USERS, USER_CHALLENGES } from "@/utils/schema/schema";
import { toId } from "@/lib/session";

export const USERS_PAGE_SIZE = 20;
export const PROGRESS_STATUSES = ["in_progress", "completed", "failed"];

const number = (expression) => expression.mapWith(Number);

// One row per user and challenge
const results = (where) =>
  db
    .select({
      challenge_id: USER_CHALLENGES.challenge_id,
      user_id: USER_CHALLENGES.user_id,
      status: sql`CASE
        WHEN MAX(${USER_CHALLENGES.status} = 'completed') = 1 THEN 'completed'
        WHEN MAX(${USER_CHALLENGES.status} IN ('accepted', 'in_progress')) = 1 THEN 'in_progress'
        ELSE 'failed' END`.as("result"),
      started_at: sql`MIN(${USER_CHALLENGES.start_date})`.mapWith(USER_CHALLENGES.start_date).as("started_at"),
      completed_at: sql`MAX(CASE WHEN ${USER_CHALLENGES.status} = 'completed' THEN ${USER_CHALLENGES.end_date} END)`
        .mapWith(USER_CHALLENGES.end_date)
        .as("completed_at"),
      points: number(sql`COALESCE(SUM(${USER_CHALLENGES.reward_points_earned}), 0)`).as("points"),
    })
    .from(USER_CHALLENGES)
    .innerJoin(CHALLENGES, eq(CHALLENGES.id, USER_CHALLENGES.challenge_id))
    .where(where)
    .groupBy(USER_CHALLENGES.challenge_id, USER_CHALLENGES.user_id)
    .as("results");

const counts = (r) => ({
  attempted: number(sql`COUNT(*)`),
  in_progress: number(sql`COALESCE(SUM(${r.status} = 'in_progress'), 0)`),
  completed: number(sql`COALESCE(SUM(${r.status} = 'completed'), 0)`),
  failed: number(sql`COALESCE(SUM(${r.status} = 'failed'), 0)`),
});

export const noProgress = { attempted: 0, in_progress: 0, completed: 0, failed: 0 };

/** Totals over every challenge that matches `where` (a condition on CHALLENGES). */
export async function countProgress(where) {
  const r = results(where);
  const [row] = await db
    .select({
      ...counts(r),
      users: number(sql`COUNT(DISTINCT ${r.user_id})`),
      points: number(sql`COALESCE(SUM(${r.points}), 0)`),
    })
    .from(r);
  return row;
}

/** Map of challenge id -> counts, for the challenges someone has attempted. */
export async function progressByChallenge(ids) {
  if (!ids.length) return new Map();
  const r = results(inArray(CHALLENGES.id, ids));
  const rows = await db.select({ challenge_id: r.challenge_id, ...counts(r) }).from(r).groupBy(r.challenge_id);
  return new Map(rows.map(({ challenge_id, ...progress }) => [challenge_id, progress]));
}

/** The users behind one challenge's numbers, latest first, optionally with one status. */
export async function listChallengeUsers(challengeId, params) {
  const r = results(eq(CHALLENGES.id, challengeId));
  const status = PROGRESS_STATUSES.includes(params.get("status")) ? params.get("status") : null;
  const where = status ? eq(r.status, status) : undefined;

  const [{ total }] = await db.select({ total: number(sql`COUNT(*)`) }).from(r).where(where);
  const pages = Math.max(1, Math.ceil(total / USERS_PAGE_SIZE));
  const page = Math.min(toId(params.get("page")) || 1, pages);

  const users = await db
    .select({
      user_id: r.user_id,
      name: USERS.name,
      username: USERS.username,
      status: r.status,
      started_at: r.started_at,
      completed_at: r.completed_at,
      points: r.points,
      proof_url: sql`(SELECT pm.media_url FROM people_media pm
        JOIN people_data pd ON pd.id = pm.people_data_id
        WHERE pd.challenge_id = ${challengeId} AND pd.user_id = ${r.user_id}
        ORDER BY pm.id DESC LIMIT 1)`,
    })
    .from(r)
    .innerJoin(USERS, eq(USERS.id, r.user_id))
    .where(where)
    .orderBy(desc(sql`COALESCE(${r.completed_at}, ${r.started_at})`), asc(r.user_id))
    .limit(USERS_PAGE_SIZE)
    .offset((page - 1) * USERS_PAGE_SIZE);

  return { users, total, page, pages };
}
