// /api/admin/pages/:id/districts
//   GET  -> the page's districts
//   POST { name, geometry } -> add a district; geometry is its GeoJSON outline
import { NextResponse } from "next/server";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/utils";
import { DISTRICTS, PAGES } from "@/utils/schema/schema";
import { withSuperAdmin } from "@/lib/adminSession";
import { toId } from "@/lib/session";
import { geojsonBounds } from "@/utils/map/geometry";

const MAX_OUTLINE_BYTES = 3 * 1024 * 1024;

export const GET = withSuperAdmin(async (req, { params }) => {
  const pageId = toId(params.id);
  if (!pageId) return NextResponse.json({ message: "Invalid page" }, { status: 400 });
  const rows = await db
    .select({ id: DISTRICTS.id, name: DISTRICTS.name, latitude: DISTRICTS.latitude, longitude: DISTRICTS.longitude })
    .from(DISTRICTS)
    .where(eq(DISTRICTS.page_id, pageId))
    .orderBy(asc(DISTRICTS.name));
  return NextResponse.json({
    districts: rows.map((d) => ({
      ...d,
      latitude: d.latitude == null ? null : Number(d.latitude),
      longitude: d.longitude == null ? null : Number(d.longitude),
    })),
  });
});

/** Outline bounds, or null when it is not a usable Polygon / MultiPolygon. */
function outlineBounds(geometry) {
  if (!["Polygon", "MultiPolygon"].includes(geometry?.type) || !Array.isArray(geometry.coordinates)) return null;
  try {
    const bounds = geojsonBounds(geometry);
    const valid = bounds?.flat().every(Number.isFinite);
    const [[minLat, minLng], [maxLat, maxLng]] = valid ? bounds : [[-91, 0], [0, 0]];
    return minLat >= -90 && maxLat <= 90 && minLng >= -180 && maxLng <= 180 ? bounds : null;
  } catch {
    return null;
  }
}

export const POST = withSuperAdmin(async (req, { params }) => {
  const pageId = toId(params.id);
  const text = await req.text();
  if (text.length > MAX_OUTLINE_BYTES) {
    return NextResponse.json({ message: "That outline is too detailed to save" }, { status: 413 });
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ message: "Invalid request" }, { status: 400 });
  }

  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 150) {
    return NextResponse.json({ message: "Enter a district name (150 characters at most)" }, { status: 400 });
  }
  const bounds = outlineBounds(body.geometry);
  if (!bounds) return NextResponse.json({ message: "Choose a district with an outline" }, { status: 400 });

  const [page] = await db.select({ id: PAGES.id }).from(PAGES).where(eq(PAGES.id, pageId)).limit(1);
  if (!page) return NextResponse.json({ message: "Page not found" }, { status: 404 });

  // The map finds a district by its name, so a page can't have two with the same one
  const [same] = await db
    .select({ id: DISTRICTS.id })
    .from(DISTRICTS)
    .where(and(eq(DISTRICTS.page_id, pageId), eq(sql`LOWER(${DISTRICTS.name})`, name.toLowerCase())))
    .limit(1);
  if (same) return NextResponse.json({ message: `This page already has a district called ${name}` }, { status: 409 });

  const [[minLat, minLng], [maxLat, maxLng]] = bounds;
  const latitude = ((minLat + maxLat) / 2).toFixed(7);
  const longitude = ((minLng + maxLng) / 2).toFixed(7);
  const geojson = { type: body.geometry.type, coordinates: body.geometry.coordinates };
  const [result] = await db.insert(DISTRICTS).values({ page_id: pageId, name, latitude, longitude, geojson });

  return NextResponse.json(
    { district: { id: result.insertId, name, latitude: Number(latitude), longitude: Number(longitude) } },
    { status: 201 }
  );
});
