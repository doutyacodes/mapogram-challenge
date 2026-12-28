const { connect } = require('./db');

async function checkGeo() {
  const c = await connect();

  try {
    const [rows] = await c.execute(`SELECT name, JSON_TYPE(geojson) as g_type, SUBSTRING(geojson, 1, 500) as g_start FROM districts WHERE id=10101`);
    console.log(JSON.stringify(rows, null, 2));
  } catch (err) {
    console.error(err);
  } finally {
    c.end();
  }
}

checkGeo();
