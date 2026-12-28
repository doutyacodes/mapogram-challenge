const { connect } = require('./db');

async function checkID() {
  const c = await connect();

  try {
    const [rows] = await c.execute(`SELECT id, name FROM districts WHERE page_id=20000 AND name = 'Kanyakumari'`);
    console.log(JSON.stringify(rows, null, 2));
  } catch (err) {
    console.error(err);
  } finally {
    c.end();
  }
}

checkID();
