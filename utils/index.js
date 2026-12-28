import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";

// Database settings come from the environment (.env.local on a computer, project
// settings on the host). Never put them in the code.
const REQUIRED = ["DB_HOST", "DB_USER", "DB_PASSWORD", "DB_NAME"];

function createPool() {
  const missing = REQUIRED.filter((key) => process.env[key] === undefined);
  if (missing.length) {
    throw new Error(`Database settings missing: ${missing.join(", ")}. Add them to the environment.`);
  }
  // A pool, not one shared connection: it reconnects after a drop, and each
  // transaction gets a connection of its own.
  return mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    // Encrypt the connection. MySQL 8's newer login type (caching_sha2_password) also needs
    // this to log in. The server's certificate is self-signed, so it is not verified.
    // DB_SSL=off is for a local server without SSL.
    ssl: process.env.DB_SSL === "off" ? undefined : { rejectUnauthorized: false },
    connectionLimit: Number(process.env.DB_POOL_SIZE || 5),
    maxIdle: 2,
    idleTimeout: 60000,
    enableKeepAlive: true,
  });
}

// Reuse the pool when the dev server reloads this file
const pool = globalThis.__mapogramDbPool ?? createPool();
if (process.env.NODE_ENV !== "production") globalThis.__mapogramDbPool = pool;

export const db = drizzle(pool);
