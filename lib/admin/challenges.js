// Reading and saving challenges for the admin panel. Server-only.
import { and, asc, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { db } from "@/utils";
import { CHALLENGES, CHALLENGE_MEDIA, DISTRICTS, PAGES, PAGE_TYPES, USERS } from "@/utils/schema/schema";
import { CHALLENGE_CATEGORIES, challengeCategory, verificationMethod } from "@/utils/challengePages";
import { getOrCreateQrText } from "@/lib/challengeQr";
import { countProgress, noProgress, progressByChallenge } from "@/lib/admin/progress";
import { toId } from "@/lib/session";

export const PAGE_SIZE = 25;

// Kept in step with category, because older screens group challenges by frequency
const FREQUENCY = { Challenges: "once", Places: "experience", Food: "food", Activity: "contest", Events: "event" };

// Rows from before the category column have NULL; this is challengeCategory() in SQL
const categorySql = sql`COALESCE(${CHALLENGES.category}, CASE
  WHEN ${CHALLENGES.frequency} = 'food' OR ${CHALLENGES.exp_type} IN ('breakfast', 'biriyani') THEN 'Food'
  WHEN ${CHALLENGES.frequency} IN ('contest', 'quiz') THEN 'Activity'
  WHEN ${CHALLENGES.frequency} = 'event' THEN 'Events'
  WHEN ${CHALLENGES.exp_type} = 'arts' OR ${CHALLENGES.frequency} = 'experience' THEN 'Places'
  ELSE 'Challenges' END)`;

const imageSql = sql`(SELECT cm.media_url FROM challenge_media cm
  WHERE cm.challenge_id = ${CHALLENGES.id} AND cm.media_type = 'image'
  ORDER BY cm.display_order, cm.id LIMIT 1)`;

const columns = {
  id: CHALLENGES.id,
  page_id: CHALLENGES.page_id,
  page_name: PAGES.name,
  page_category: PAGE_TYPES.category,
  district_id: CHALLENGES.district_id,
  district_name: DISTRICTS.name,
  title: CHALLENGES.title,
  description: CHALLENGES.description,
  category: CHALLENGES.category,
  frequency: CHALLENGES.frequency,
  exp_type: CHALLENGES.exp_type,
  logo_url: CHALLENGES.logo_url,
  details: CHALLENGES.details,
  entry_points: CHALLENGES.entry_points,
  reward_points: CHALLENGES.reward_points,
  latitude: CHALLENGES.latitude,
  longitude: CHALLENGES.longitude,
  radius_meters: CHALLENGES.radius_meters,
  is_active: CHALLENGES.is_active,
  participants_count: CHALLENGES.participants_count,
  created_at: CHALLENGES.created_at,
  created_by: CHALLENGES.created_by,
  created_by_name: sql`COALESCE(${USERS.name}, ${USERS.username})`,
  image_url: imageSql,
};

const query = () =>
  db
    .select(columns)
    .from(CHALLENGES)
    .leftJoin(PAGES, eq(PAGES.id, CHALLENGES.page_id))
    .leftJoin(PAGE_TYPES, eq(PAGE_TYPES.id, PAGES.page_type_id))
    .leftJoin(DISTRICTS, eq(DISTRICTS.id, CHALLENGES.district_id))
    .leftJoin(USERS, eq(USERS.id, CHALLENGES.created_by));

const parseDetails = (value) => {
  if (!value) return {};
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) || {};
  } catch {
    return {};
  }
};

function toRow({ page_category, frequency, exp_type, latitude, longitude, details, ...row }) {
  const category = challengeCategory({ category: row.category, frequency, exp_type });
  return {
    ...row,
    category,
    details: parseDetails(details),
    latitude: latitude == null ? null : Number(latitude),
    longitude: longitude == null ? null : Number(longitude),
    is_active: Boolean(row.is_active),
    verification: verificationMethod({ category }, page_category),
  };
}

export async function getChallenge(id) {
  const [row] = await query().where(eq(CHALLENGES.id, id)).limit(1);
  if (!row) return null;
  return { ...toRow(row), progress: (await progressByChallenge([id])).get(id) ?? noProgress };
}

// Most attempted / completed first. Counts people, like the numbers in the list.
const SORTS = {
  attempted: sql`(SELECT COUNT(DISTINCT uc.user_id) FROM user_challenges uc WHERE uc.challenge_id = ${CHALLENGES.id})`,
  completed: sql`(SELECT COUNT(DISTINCT uc.user_id) FROM user_challenges uc
    WHERE uc.challenge_id = ${CHALLENGES.id} AND uc.status = 'completed')`,
};

export async function listChallenges(params) {
  const conditions = [];
  const pageId = toId(params.get("page_id"));
  const districtId = toId(params.get("district_id"));
  const category = params.get("category");
  const status = params.get("status");
  const added = params.get("added");
  const search = (params.get("search") || "").trim().slice(0, 100);

  if (pageId) conditions.push(eq(CHALLENGES.page_id, pageId));
  if (districtId) conditions.push(eq(CHALLENGES.district_id, districtId));
  if (CHALLENGE_CATEGORIES.includes(category)) conditions.push(sql`${categorySql} = ${category}`);
  if (status === "active") conditions.push(eq(CHALLENGES.is_active, true));
  if (status === "off") conditions.push(or(eq(CHALLENGES.is_active, false), isNull(CHALLENGES.is_active)));
  if (added === "panel") conditions.push(sql`${CHALLENGES.created_by} IS NOT NULL`);
  if (search) conditions.push(like(CHALLENGES.title, `%${search.replace(/[\\%_]/g, "\\$&")}%`));
  const where = conditions.length ? and(...conditions) : undefined;

  const [[{ total }], summary] = await Promise.all([
    db.select({ total: sql`COUNT(*)`.mapWith(Number) }).from(CHALLENGES).where(where),
    countProgress(where),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(toId(params.get("page")) || 1, pages);
  const rows = await query()
    .where(where)
    .orderBy(...(SORTS[params.get("sort")] ? [desc(SORTS[params.get("sort")])] : []), desc(CHALLENGES.id))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  const progress = await progressByChallenge(rows.map((row) => row.id));
  return {
    challenges: rows.map((row) => ({ ...toRow(row), progress: progress.get(row.id) ?? noProgress })),
    summary,
    total,
    page,
    pages,
  };
}

// ---------------------------------------------------------------------------
// Checking what the form sends

const text = (value) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");

/** Turn the form into clean values. Returns { values, image_url } or { errors: { field: message } }. */
export async function readChallengeForm(body) {
  const errors = {};
  const short = (field, max) => {
    const value = text(body[field]);
    if (value.length > max) errors[field] = `${max} characters at most`;
    return value || null;
  };
  const number = (field, { min, max, fallback, label }) => {
    const raw = text(body[field]);
    if (!raw) return fallback;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min || n > max) {
      errors[field] = `${label} must be a whole number from ${min} to ${max.toLocaleString("en-IN")}`;
      return fallback;
    }
    return n;
  };
  const link = (field) => {
    const value = text(body[field]);
    if (!value) return null;
    let ok = false;
    try {
      ok = ["https:", "http:"].includes(new URL(value).protocol) && value.length <= 255;
    } catch {
      /* not a link */
    }
    if (!ok) errors[field] = "Enter a full web address, 255 characters at most";
    return value;
  };

  const title = text(body.title);
  if (!title) errors.title = "Enter a title";
  else if (title.length > 255) errors.title = "255 characters at most";
  const description = text(body.description);
  if (!description) errors.description = "Enter a description";
  else if (description.length > 5000) errors.description = "5,000 characters at most";
  if (!CHALLENGE_CATEGORIES.includes(body.category)) errors.category = "Choose a category";

  const image_url = link("image_url");
  if (!image_url && !errors.image_url) errors.image_url = "Add an image";
  const logo_url = link("logo_url");

  const reward_points = number("reward_points", { min: 0, max: 100000, fallback: 0, label: "Points" });
  const entry_points = number("entry_points", { min: 0, max: 100000, fallback: 0, label: "Entry points" });
  const radius_meters = number("radius_meters", { min: 5, max: 10000, fallback: 20, label: "Distance" });

  let latitude = null;
  let longitude = null;
  if (text(body.latitude) || text(body.longitude)) {
    const [lat, lng] = [Number(text(body.latitude) || NaN), Number(text(body.longitude) || NaN)];
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      latitude = lat.toFixed(7);
      longitude = lng.toFixed(7);
    } else errors.location = "Choose a place on the map";
  } else errors.location = "Choose a place on the map";

  const ratingText = text(body.rating);
  const rating = ratingText ? Number(ratingText) : null;
  if (rating !== null && !(rating >= 0 && rating <= 5)) errors.rating = "Rating is from 0 to 5";

  const tags = [...new Set((Array.isArray(body.tags) ? body.tags : text(body.tags).split(",")).map(text).filter(Boolean))];
  if (tags.length > 10 || tags.some((tag) => tag.length > 40)) errors.tags = "10 tags at most, 40 characters each";

  const details = {
    tags,
    price: short("price", 60),
    food_name: short("food_name", 120),
    rating,
    duration: short("duration", 60),
    event_date: short("event_date", 60),
    hours: short("hours", 60),
  };

  const page_id = toId(body.page_id);
  const district_id = toId(body.district_id);
  if (!page_id) errors.page_id = "Choose a page";
  if (!district_id) errors.district_id = "Choose a district";
  if (page_id && district_id) {
    const [district] = await db
      .select({ id: DISTRICTS.id })
      .from(DISTRICTS)
      .where(and(eq(DISTRICTS.id, district_id), eq(DISTRICTS.page_id, page_id)))
      .limit(1);
    if (!district) errors.district_id = "That district is not on this page";
  }

  if (Object.keys(errors).length) return { errors };
  return {
    image_url,
    details,
    values: {
      page_id,
      district_id,
      title,
      description,
      category: body.category,
      logo_url,
      entry_points,
      reward_points,
      radius_meters,
      latitude,
      longitude,
      is_active: body.is_active !== false,
    },
  };
}

/** Form details over the stored ones; empty fields are removed, unknown ones are kept. */
function mergeDetails(stored, details) {
  const merged = { ...stored, ...details };
  for (const [key, value] of Object.entries(merged)) {
    if (value === null || value === "" || (Array.isArray(value) && !value.length)) delete merged[key];
  }
  return Object.keys(merged).length ? merged : null;
}

export async function createChallenge({ values, details, image_url }, adminUserId) {
  const id = await db.transaction(async (tx) => {
    const [result] = await tx.insert(CHALLENGES).values({
      ...values,
      details: mergeDetails({}, details),
      frequency: FREQUENCY[values.category],
      created_by: adminUserId,
    });
    await tx
      .insert(CHALLENGE_MEDIA)
      .values({ challenge_id: result.insertId, media_type: "image", media_url: image_url, display_order: 0 });
    await getOrCreateQrText(result.insertId, adminUserId, tx);
    return result.insertId;
  });
  return getChallenge(id);
}

export async function updateChallenge(current, { values, details, image_url }) {
  await db.transaction(async (tx) => {
    await tx
      .update(CHALLENGES)
      .set({
        ...values,
        details: mergeDetails(current.details, details),
        ...(values.category === current.category ? {} : { frequency: FREQUENCY[values.category], exp_type: null }),
      })
      .where(eq(CHALLENGES.id, current.id));

    if (image_url !== current.image_url) {
      const [image] = await tx
        .select({ id: CHALLENGE_MEDIA.id })
        .from(CHALLENGE_MEDIA)
        .where(and(eq(CHALLENGE_MEDIA.challenge_id, current.id), eq(CHALLENGE_MEDIA.media_type, "image")))
        .orderBy(asc(CHALLENGE_MEDIA.display_order), asc(CHALLENGE_MEDIA.id))
        .limit(1);
      if (image) {
        await tx.update(CHALLENGE_MEDIA).set({ media_url: image_url }).where(eq(CHALLENGE_MEDIA.id, image.id));
      } else {
        await tx
          .insert(CHALLENGE_MEDIA)
          .values({ challenge_id: current.id, media_type: "image", media_url: image_url, display_order: 0 });
      }
    }
  });
  return getChallenge(current.id);
}

export async function setChallengeActive(id, isActive) {
  await db.update(CHALLENGES).set({ is_active: isActive }).where(eq(CHALLENGES.id, id));
  return getChallenge(id);
}
