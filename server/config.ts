/** Everything set from outside, checked once at startup. See .env.example. */
const env = process.env;
const production = env.NODE_ENV === "production";
const number = (name: string, fallback: number) => {
  const n = Number(env[name] ?? fallback);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name} must be a number`);
  return n;
};
function required(name: string, inDevelopment: string): string {
  const v = env[name];
  if (v) return v;
  if (production) throw new Error(`${name} is not set. See .env.example.`);
  return inDevelopment;
}

export const config = {
  production,
  port: number("PORT", 3000),
  // Render says what address it gave us, so there is nothing to fill in until you have a domain
  url: (env.APP_URL || env.RENDER_EXTERNAL_URL || required("APP_URL", "http://localhost:5173")).replace(/\/$/, ""),
  databaseUrl: required("DATABASE_URL", "postgres://postgres@localhost:5432/yourbasket"),
  authSecret: required("AUTH_SECRET", "only-for-development-only-for-development"),
  /** Who runs the site, for the legal pages and emails. */
  operator: env.OPERATOR_NAME ?? "",
  contactEmail: env.CONTACT_EMAIL ?? "",
  signups: env.SIGNUPS !== "closed",
  google: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } : null,
  email: env.RESEND_API_KEY && env.EMAIL_FROM ? { key: env.RESEND_API_KEY, from: env.EMAIL_FROM } : null,
  s3: env.S3_BUCKET
    ? { bucket: env.S3_BUCKET, endpoint: env.S3_ENDPOINT, region: env.S3_REGION ?? "auto", accessKeyId: required("S3_ACCESS_KEY_ID", ""), secretAccessKey: required("S3_SECRET_ACCESS_KEY", "") }
    : null,
  dataDir: env.DATA_DIR ?? "./data",
  ai: {
    enabled: Boolean(env.ANTHROPIC_API_KEY),
    model: env.AI_MODEL ?? "claude-opus-5-6",
    atOnce: number("SORT_AT_ONCE", 4),
  },
  push: env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY } : null,
  limits: {
    /** Per person. */
    sortsPerMonth: number("SORTS_PER_MONTH", 100),
    storageBytes: number("STORAGE_MB", 1000) * 1024 * 1024,
    /** For everyone together: the most the AI bill can grow in a day. */
    sortsPerDay: number("SORTS_PER_DAY", 1000),
  },
};
export type Config = typeof config;
