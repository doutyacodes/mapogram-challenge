const { connect } = require('./db');

async function checkCoords() {
  const c = await connect();

  try {
    const [rows] = await c.execute(`
      SELECT name, latitude, longitude 
      FROM districts 
      WHERE page_id=20000 
      AND (name = 'Madurai' OR name = 'Virudhunagar' OR name = 'Kanyakumari')
    `);
    console.log(JSON.stringify(rows, null, 2));
  } catch (err) {
    console.error(err);
  } finally {
    c.end();
  }
}

checkCoords();
