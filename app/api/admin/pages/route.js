// GET /api/admin/pages - every page, with how many districts and challenges it has
import { NextResponse } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/utils";
import { PAGES, PAGE_TYPES } from "@/utils/schema/schema";
import { withSuperAdmin } from "@/lib/adminSession";
import { CHALLENGE_PAGE_TYPE_CATEGORY } from "@/utils/challengePages";

export const GET = withSuperAdmin(async () => {
  const rows = await db
    .select({
      id: PAGES.id,
      name: PAGES.name,
      username: PAGES.username,
      type: PAGE_TYPES.name,
      type_category: PAGE_TYPES.category,
      districts: sql`(SELECT COUNT(*) FROM districts d WHERE d.page_id = ${PAGES.id})`.mapWith(Number),
      challenges: sql`(SELECT COUNT(*) FROM challenges c WHERE c.page_id = ${PAGES.id})`.mapWith(Number),
    })
    .from(PAGES)
    .leftJoin(PAGE_TYPES, eq(PAGE_TYPES.id, PAGES.page_type_id))
    .orderBy(asc(PAGES.name), asc(PAGES.id));

  return NextResponse.json({
    pages: rows.map(({ type_category, ...page }) => ({
      ...page,
      is_challenge_page: type_category === CHALLENGE_PAGE_TYPE_CATEGORY,
    })),
  });
});
