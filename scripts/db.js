// Database connection for the scripts in this folder. Settings come from .env.local.
const path = require('path');
const mysql = require('mysql2/promise');
require('@next/env').loadEnvConfig(path.resolve(__dirname, '..'));

module.exports.connect = () =>
  mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: process.env.DB_SSL === 'off' ? undefined : { rejectUnauthorized: false }, // see utils/index.js
  });
