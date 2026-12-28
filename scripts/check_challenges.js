const { connect } = require('./db');

async function checkChallenges() {
  const c = await connect();

  try {
    const [rows] = await c.execute(`SELECT id, title, district_id FROM challenges WHERE page_id=20000 LIMIT 5`);
    console.log(JSON.stringify(rows, null, 2));
  } catch (err) {
    console.error(err);
  } finally {
    c.end();
  }
}

checkChallenges();
