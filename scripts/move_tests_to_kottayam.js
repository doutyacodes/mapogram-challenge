// Test data: the challenges of four pages were given locations in Kottayam town
// (add_missing_locations.js). This adds a Kottayam district, copied from the Kerala page, to
// those pages and moves the challenges into it, so they are inside a shaded district.
//
//   node scripts/move_tests_to_kottayam.js            # only show what would change
//   node scripts/move_tests_to_kottayam.js --apply    # move them
//   node scripts/move_tests_to_kottayam.js --undo     # put them back, before launch
const { connect } = require("./db");

const KERALA_PAGE = 999991;
const NAME = "Kottayam";

// Where they came from: page, district id, district name, first and last challenge id
const FROM = [
  [999994, 10208, "Wayanad", 14175, 14184],
  [999994, 10209, "Idukki", 14185, 14194],
  [999994, 10210, "Kodagu", 14195, 14204],
  [999994, 10211, "Chikkamagaluru", 14205, 14214],
  [999994, 10212, "Nilgiris", 14215, 14224],
  [999994, 10213, "Dindigul", 14225, 14234],
  [999995, 10214, "Thiruvananthapuram", 14235, 14244],
  [999995, 10215, "Ernakulam", 14245, 14254],
  [999995, 10216, "Bengaluru Urban", 14255, 14264],
  [999995, 10217, "Chennai", 14265, 14274],
  [999995, 10218, "Coimbatore", 14275, 14284],
  [999996, 10219, "Ernakulam", 14285, 14294],
  [999996, 10220, "Kozhikode", 14295, 14304],
  [999996, 10221, "Thrissur", 14305, 14314],
  [999996, 10222, "Dakshina Kannada", 14315, 14324],
  [999996, 10223, "Bengaluru Urban", 14325, 14334],
  [999996, 10224, "Madurai", 14335, 14344],
  [999997, 10225, "Thiruvananthapuram", 14345, 14354],
  [999997, 10226, "Ernakulam", 14355, 14364],
  [999997, 10227, "Thrissur", 14365, 14374],
  [999997, 10228, "Chennai", 14375, 14384],
  [999997, 10229, "Bengaluru Urban", 14385, 14394],
];

async function findKottayam(conn, pageId) {
  const [[row]] = await conn.query("SELECT id FROM districts WHERE page_id = ? AND name = ? LIMIT 1", [pageId, NAME]);
  return row?.id ?? null;
}

async function addKottayam(conn, pageId) {
  const [result] = await conn.query(
    `INSERT INTO districts (page_id, name, description, image_url, latitude, longitude, geojson)
     SELECT ?, name, description, image_url, latitude, longitude, geojson
     FROM districts WHERE page_id = ? AND name = ? LIMIT 1`,
    [pageId, KERALA_PAGE, NAME]
  );
  if (!result.affectedRows) throw new Error("The Kerala page has no Kottayam district to copy");
  return result.insertId;
}

async function main() {
  const undo = process.argv.includes("--undo");
  const save = undo || process.argv.includes("--apply");
  const conn = await connect();
  try {
    await conn.beginTransaction();
    let moved = 0;
    for (const pageId of new Set(FROM.map(([page]) => page))) {
      const existing = await findKottayam(conn, pageId);
      if (undo && !existing) continue;
      const kottayam = existing ?? (await addKottayam(conn, pageId));
      for (const [page, district, name, first, last] of FROM) {
        if (page !== pageId) continue;
        // Only challenges still where this script expects them; others were changed by hand
        const [from, to] = undo ? [kottayam, district] : [district, kottayam];
        const [result] = await conn.query(
          "UPDATE challenges SET district_id = ? WHERE page_id = ? AND district_id = ? AND id BETWEEN ? AND ?",
          [to, pageId, from, first, last]
        );
        moved += result.affectedRows;
        console.log(pageId, undo ? `${NAME} -> ${name}` : `${name} -> ${NAME}`, result.affectedRows);
      }
      if (undo) {
        // Keep the district when other challenges were added to it
        const [[{ n }]] = await conn.query("SELECT COUNT(*) AS n FROM challenges WHERE district_id = ?", [kottayam]);
        if (!n) await conn.query("DELETE FROM districts WHERE id = ?", [kottayam]);
        console.log(pageId, n ? `kept ${NAME}, ${n} other challenges use it` : `removed ${NAME}`);
      }
    }
    if (save) await conn.commit();
    else await conn.rollback();
    console.log(`${save ? "Moved" : "Would move"} ${moved} challenges`);
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    await conn.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
