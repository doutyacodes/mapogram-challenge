import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd()); // reads .env.local, like the app does

export default {
  schema: "./utils/schema/**/*.{js,ts}", // Load all files recursively
  dialect: "mysql",
  dbCredentials: {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  },
};
