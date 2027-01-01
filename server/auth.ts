import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { bearer } from "better-auth/plugins";
import type { Config } from "./config";
import type { Db } from "./db";
import type { SendEmail } from "./email";

export function makeAuth(config: Config, db: Db, send: SendEmail, onDelete: (userId: string) => Promise<void>) {
  return betterAuth({
    appName: "Your Basket",
    baseURL: config.url,
    basePath: "/api/auth",
    secret: config.authSecret,
    trustedOrigins: [config.url],
    database: db,
    emailAndPassword: {
      enabled: true,
      disableSignUp: !config.signups,
      minPasswordLength: 10,
      // Without this, made-up addresses could each use up a free allowance
      requireEmailVerification: config.email !== null,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) =>
        send(user.email, "Choose a new password", "Someone, hopefully you, asked to reset the password for Your Basket. If it wasn't you, ignore this email.", { label: "Choose a new password", url }),
    },
    emailVerification: {
      sendOnSignUp: config.email !== null,
      autoSignInAfterVerification: true,
      sendVerificationEmail: ({ user, url }) =>
        send(user.email, "Confirm your email", "Welcome to Your Basket! Confirm your email and Basket can start tidying.", { label: "Confirm my email", url }),
    },
    socialProviders: config.google ? { google: { ...config.google, disableSignUp: !config.signups } } : {},
    user: { deleteUser: { enabled: true, beforeDelete: (user) => onDelete(user.id) } },
    session: { expiresIn: 60 * 60 * 24 * 60, updateAge: 60 * 60 * 24 },
    rateLimit: { enabled: config.production, storage: "database" },
    advanced: { useSecureCookies: config.url.startsWith("https://") },
    telemetry: { enabled: false },
    plugins: [bearer()], // for the iPhone app, which has no cookies
  });
}
export type Auth = ReturnType<typeof makeAuth>;

export async function migrateAuth(auth: Auth): Promise<void> {
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
}
