/**
 * Seeded staff credentials used by the E2E suite. These match the fixed
 * data produced by prisma/seed.ts (run against the test DB in
 * e2e/global-setup.ts before every test run) — do not use these for
 * anything beyond the test database.
 */
export const SEEDED_USERS = {
  owner: {
    email: "owner@hotel.com",
    password: "adminpassword",
    role: "Owner",
    staffId: "STF001",
    homePath: "/dashboard",
  },
  manager: {
    email: "manager@hotel.com",
    password: "managerpassword",
    role: "Manager",
    staffId: "STF002",
    homePath: "/dashboard",
  },
  receptionist: {
    email: "reception@hotel.com",
    password: "receptionpassword",
    role: "Receptionist",
    staffId: "STF003",
    homePath: "/receptionist",
  },
  cooker: {
    email: "cook@hotel.com",
    password: "cookpassword",
    role: "Cooker",
    staffId: "STF004",
    homePath: "/kitchen",
  },
  cleaner: {
    email: "cleaner@hotel.com",
    password: "cleanerpassword",
    role: "Cleaner",
    staffId: "STF005",
    homePath: "/cleaner",
  },
} as const;

export type SeededUser = (typeof SEEDED_USERS)[keyof typeof SEEDED_USERS];

/**
 * A dedicated staff account that only the session-security spec is allowed
 * to mutate (deactivate/reactivate). Kept separate from SEEDED_USERS so
 * tests running in other parallel workers never race against it.
 * Created directly in e2e/global-setup.ts (not in prisma/seed.ts) so it
 * never leaks into the normal dev/prod seed.
 */
export const SPARE_USER = {
  email: "e2e.spare@hotel.com",
  password: "spareE2EPassword1",
  role: "Cleaner",
  staffId: "STF-E2E-SPARE",
  homePath: "/cleaner",
} as const;
