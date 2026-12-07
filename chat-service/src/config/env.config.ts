import dotenv from "dotenv";
dotenv.config();

const required = (key: string) => {
  const v = process.env[key];
  if (!v) throw new Error(`Missing ${key} environment variable`);
  return v;
};

const positiveInt = (key: string, fallback: number) => {
  const v = Number(process.env[key] ?? fallback);
  if (!Number.isInteger(v) || v < 1) throw new Error(`${key} must be a positive whole number`);
  return v;
};

export const env = {
  PORT: Number(required("PORT")),
  NODE_ENV: process.env.NODE_ENV ?? "development",
  DATABASE_URL: required("DATABASE_URL"),
  RABBITMQ_URL: required("RABBITMQ_URL"),
  CLIENT_URL: process.env.CLIENT_URL ?? "http://localhost:3000", // the frontend; CORS itself is in config/cors.ts
  PUBLIC_RETENTION_DAYS: positiveInt("PUBLIC_RETENTION_DAYS", 3), // how long public room messages are kept
  MAX_SOCKETS_PER_USER: positiveInt("MAX_SOCKETS_PER_USER", 5), // tabs/devices per user, per replica
};