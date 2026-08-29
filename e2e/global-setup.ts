import { execSync } from "child_process";
import path from "path";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { SPARE_USER } from "./fixtures/credentials";

/**
 * Runs once before the whole Playwright suite. Applies pending Prisma
 * migrations (and creates the database if it doesn't exist yet) against
 * the dedicated test database defined in .env.test, then seeds it.
 *
 * Refuses to run if .env.test's DATABASE_URL matches .env's — that would
 * mean tests are about to run migrations/seeds against the dev database.
 */
export default async function globalSetup() {
  const root = path.resolve(__dirname, "..");

  const devEnv = dotenv.config({ path: path.join(root, ".env") }).parsed ?? {};
  const testEnv = dotenv.config({ path: path.join(root, ".env.test") }).parsed ?? {};

  const testDatabaseUrl = testEnv.DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error(
      "DATABASE_URL is not set in .env.test. Copy .env.test.example to .env.test and fill it in."
    );
  }

  if (devEnv.DATABASE_URL && devEnv.DATABASE_URL === testDatabaseUrl) {
    throw new Error(
      "DATABASE_URL in .env.test is identical to .env — refusing to run E2E migrations/seed against your dev database. Point .env.test at a separate database (e.g. hotel_management_test)."
    );
  }

  execSync("npx prisma migrate deploy", {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
  });

  execSync("npx prisma db seed", {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
  });

  // Seed one extra account dedicated to tests that mutate account state
  // (deactivation/reactivation). Created here — not in prisma/seed.ts — so
  // it never leaks into the normal dev/prod seed, and lives at a fixed ID
  // so this step is idempotent across re-runs.
  const prisma = new PrismaClient({ datasourceUrl: testDatabaseUrl });
  try {
    const passwordHash = await bcrypt.hash(SPARE_USER.password, 10);

    const spare = await prisma.staff.upsert({
      where: { staff_id: SPARE_USER.staffId },
      update: { is_active: true },
      create: {
        staff_id: SPARE_USER.staffId,
        username: "e2e_spare",
        password_hash: passwordHash,
        role: SPARE_USER.role,
        first_name: "E2E",
        last_name: "Spare",
        name: "E2E Spare",
        department: "Cleaning",
        contact_number: "0000000000",
        email: SPARE_USER.email,
        email_verified: true,
        salary: 1000.0,
        is_active: true,
      },
    });

    await prisma.account.upsert({
      where: { issuer_account_id: { issuer: "local:credential", account_id: spare.id } },
      update: { password: passwordHash },
      create: {
        account_id: spare.id,
        provider_id: "credential",
        issuer: "local:credential",
        user_id: spare.id,
        password: passwordHash,
      },
    });
  } finally {
    await prisma.$disconnect();
  }
}
