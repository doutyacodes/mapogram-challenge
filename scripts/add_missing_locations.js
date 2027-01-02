// Test data: gives every challenge without a location a public place in Kottayam town
// (bus stops, stations, markets; positions from OpenStreetMap, ODbL) and every challenge
// without a QR code a code. Existing locations and codes are never changed.
//
//   node scripts/add_missing_locations.js            # only show what would change
//   node scripts/add_missing_locations.js --apply    # save it
const { randomBytes } = require("node:crypto");
const { connect } = require("./db");

// Nearest to the town centre first, at least 150 m apart
const PLACES = [
  ["Baker Junction, Kottayam", 9.592485, 76.522158],
  ["Old Bus Stand", 9.590585, 76.521425],
  ["Kottayam Market", 9.589406, 76.524281],
  ["Pulimood Junction", 9.588461, 76.521837],
  ["Market", 9.587705, 76.524137],
  ["Dhanya Remya Theater", 9.586673, 76.52129],
  ["Children's Library", 9.590085, 76.516537],
  ["Thekkumgopuram", 9.587717, 76.517838],
  ["KSRTC Kottayam", 9.585805, 76.523438],
  ["Jubilee Park Bus Stop", 9.592211, 76.528363],
  ["Chalukunnu", 9.595208, 76.517127],
  ["Manorama Junction", 9.589064, 76.527956],
  ["Nagampadam Bus Terminal", 9.595857, 76.528007],
  ["Nagampadam", 9.597399, 76.52731],
  ["Kerala Transport", 9.583892, 76.52539],
  ["Nagampadam Bridge", 9.598419, 76.528288],
  ["Logos Junction", 9.591481, 76.531549],
  ["Chungam", 9.5999, 76.517448],
  ["Kottayam", 9.594478, 76.532283],
  ["Vasan eye", 9.584281, 76.51458],
  ["Kurishupally Junction", 9.590974, 76.511522],
  ["Aruthootti", 9.596215, 76.512272],
  ["Municipal Park", 9.588574, 76.533128],
  ["Chungam", 9.602438, 76.517467],
  ["Kodimatha", 9.579188, 76.519608],
  ["Uppoottil Kavala", 9.596151, 76.510072],
  ["Karapuzha", 9.583083, 76.510777],
  ["Choottuveli Bus Stop", 9.603558, 76.532041],
  ["Plantation", 9.588717, 76.537841],
  ["Bheemanpady", 9.583358, 76.508169],
  ["Varisserry", 9.60621, 76.513567],
  ["Thiruvathukkal", 9.58455, 76.506161],
  ["Madam", 9.607624, 76.531788],
  ["Kanjikuzhy Public Market", 9.588111, 76.541143],
  ["Alummood", 9.594057, 76.502359],
  ["Thiruvatta", 9.608133, 76.510269],
  ["Thazhathangadi", 9.591682, 76.500211],
  ["Kanjikuzhi", 9.587424, 76.543843],
  ["Elampally", 9.584599, 76.501184],
  ["Pachilakkery Junction", 9.576567, 76.505463],
  ["Chavittuvari", 9.61109, 76.533553],
  ["Muttambalam Library", 9.580625, 76.542464],
  ["Aravupuzha", 9.590241, 76.498546],
  ["Pulinakkal", 9.57847, 76.502116],
  ["Ayamanathupuzha Junction", 9.601518, 76.544291],
  ["Manikunnam", 9.585266, 76.498659],
  ["Pathinaril Chira", 9.57359, 76.505529],
  ["Devalokam", 9.577688, 76.54272],
  ["Kudayampadi Bus stop", 9.612006, 76.507605],
  ["Manipuzha", 9.566535, 76.519415],
  ["Veloor SNDP Junction", 9.586038, 76.49647],
  ["Mavelipadi", 9.609233, 76.541961],
  ["Kallupurackal", 9.578289, 76.499043],
  ["Kosamattom Kavala", 9.605664, 76.545387],
  ["Paarappadam", 9.592032, 76.494958],
  ["Parappadam", 9.587085, 76.495106],
  ["Lulu Mall", 9.564828, 76.517441],
  ["Kumaranalloor", 9.61702, 76.532164],
  ["Pandavam Bus Stop", 9.612395, 76.503909],
  ["Kuruppumpady", 9.563289, 76.52585],
];
const RADIUS_METERS = 100; // the positions are good to some tens of metres, and so is a phone

// A location is the challenge's own, or that of its first map task (see challengeLocation())
const MISSING = `FROM challenges c WHERE (c.latitude IS NULL OR c.longitude IS NULL) AND NOT EXISTS (
  SELECT 1 FROM tasks t JOIN task_map m ON m.task_id = t.id WHERE t.challenge_id = c.id AND t.is_active = 1)`;

/** Each page uses a place once; each of its districts gets places both near and far. */
function choosePlaces(rows) {
  const pages = new Map();
  for (const row of rows) {
    const districts = pages.get(row.page_id) ?? pages.set(row.page_id, new Map()).get(row.page_id);
    (districts.get(row.district_id) ?? districts.set(row.district_id, []).get(row.district_id)).push(row);
  }
  return [...pages.values()].flatMap((districts) =>
    [...districts.values()].flatMap((items, d) =>
      items.map((row, i) => ({ row, place: PLACES[(i * districts.size + d) % PLACES.length] }))
    )
  );
}

async function main() {
  const apply = process.argv.includes("--apply");
  const conn = await connect();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(`SELECT c.id, c.page_id, c.district_id, c.title ${MISSING} ORDER BY c.page_id, c.id`);
    const chosen = choosePlaces(rows);
    for (const { row, place } of chosen) {
      console.log(row.page_id, row.id, row.title, "->", place[0]);
      if (!apply) continue;
      await conn.execute("UPDATE challenges SET latitude = ?, longitude = ?, radius_meters = ? WHERE id = ?", [
        place[1], place[2], RADIUS_METERS, row.id,
      ]);
    }

    const [uncoded] = await conn.query(
      "SELECT c.id FROM challenges c LEFT JOIN challenge_qr_codes q ON q.challenge_id = c.id WHERE q.challenge_id IS NULL ORDER BY c.id"
    );
    if (apply) {
      for (let i = 0; i < uncoded.length; i += 500) {
        const values = uncoded.slice(i, i + 500).map(({ id }) => [id, randomBytes(16).toString("hex")]);
        await conn.query("INSERT IGNORE INTO challenge_qr_codes (challenge_id, code) VALUES ?", [values]);
      }
    }
    await conn.commit();
    console.log(`${apply ? "Saved" : "Would save"}: ${chosen.length} locations, ${uncoded.length} QR codes`);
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
