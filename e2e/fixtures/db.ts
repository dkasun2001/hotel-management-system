import path from "path";
import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";

// Loaded independently of playwright.config.ts's own dotenv call (rather
// than relying on worker processes inheriting process.env) so this file
// always points at the test database, however it's imported.
dotenv.config({ path: path.resolve(__dirname, "../../.env.test") });

/**
 * Direct DB access for E2E specs that need to observe or mutate state the
 * UI/API can't reach (e.g. simulating an out-of-band account deactivation).
 */
export const testDb = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });

export async function setStaffActive(staffId: string, isActive: boolean) {
  await testDb.staff.update({
    where: { staff_id: staffId },
    data: { is_active: isActive },
  });
}

export async function countSessionsForStaff(staffId: string): Promise<number> {
  const staff = await testDb.staff.findUniqueOrThrow({ where: { staff_id: staffId } });
  return testDb.session.count({ where: { user_id: staff.id } });
}

export async function deleteAllSessionsForStaff(staffId: string) {
  const staff = await testDb.staff.findUniqueOrThrow({ where: { staff_id: staffId } });
  await testDb.session.deleteMany({ where: { user_id: staff.id } });
}
