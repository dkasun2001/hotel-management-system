import { test, expect } from "@playwright/test";
import { SEEDED_USERS } from "../fixtures/credentials";
import { login } from "../fixtures/actions";

// Every route family that proxy.ts's matcher covers.
const PROTECTED_ROUTES = [
  "/dashboard",
  "/staff",
  "/rooms",
  "/receptionist",
  "/cleaner",
  "/kitchen",
  "/reports",
  "/inventory",
  "/notices",
];

test.describe("Unauthenticated visitors are redirected to /login", () => {
  for (const route of PROTECTED_ROUTES) {
    test(`GET ${route} redirects to /login when logged out`, async ({ page }) => {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login$/);
    });
  }
});

test.describe("Role-based access control on gated route families", () => {
  test("Owner can reach every role-restricted route family", async ({ page }) => {
    await login(page, SEEDED_USERS.owner.email, SEEDED_USERS.owner.password, "/dashboard");

    for (const route of ["/staff", "/rooms", "/reports", "/receptionist", "/cleaner", "/kitchen"]) {
      await page.goto(route);
      await expect(page).toHaveURL(new RegExp(`${route}$`));
    }
  });

  test("Manager can reach every role-restricted route family", async ({ page }) => {
    await login(page, SEEDED_USERS.manager.email, SEEDED_USERS.manager.password, "/dashboard");

    for (const route of ["/staff", "/rooms", "/reports", "/receptionist", "/cleaner", "/kitchen"]) {
      await page.goto(route);
      await expect(page).toHaveURL(new RegExp(`${route}$`));
    }
  });

  test("Receptionist is blocked from /staff and redirected to /unassigned", async ({ page }) => {
    await login(page, SEEDED_USERS.receptionist.email, SEEDED_USERS.receptionist.password, "/receptionist");

    await page.goto("/staff");
    await expect(page).toHaveURL(/\/unassigned$/);
  });

  test("Receptionist is specifically allowed on /staff/attendance", async ({ page }) => {
    await login(page, SEEDED_USERS.receptionist.email, SEEDED_USERS.receptionist.password, "/receptionist");

    await page.goto("/staff/attendance");
    await expect(page).toHaveURL(/\/staff\/attendance$/);
  });

  test("Receptionist is blocked from /rooms and /reports", async ({ page }) => {
    await login(page, SEEDED_USERS.receptionist.email, SEEDED_USERS.receptionist.password, "/receptionist");

    await page.goto("/rooms");
    await expect(page).toHaveURL(/\/unassigned$/);

    await page.goto("/reports");
    await expect(page).toHaveURL(/\/unassigned$/);
  });

  test("Receptionist is blocked from /cleaner and /kitchen", async ({ page }) => {
    await login(page, SEEDED_USERS.receptionist.email, SEEDED_USERS.receptionist.password, "/receptionist");

    await page.goto("/cleaner");
    await expect(page).toHaveURL(/\/unassigned$/);

    await page.goto("/kitchen");
    await expect(page).toHaveURL(/\/unassigned$/);
  });

  test("Cleaner can only reach /cleaner, not /receptionist, /kitchen, /staff, /rooms, /reports", async ({ page }) => {
    await login(page, SEEDED_USERS.cleaner.email, SEEDED_USERS.cleaner.password, "/cleaner");

    for (const route of ["/receptionist", "/kitchen", "/staff", "/rooms", "/reports"]) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/unassigned$/);
    }

    await page.goto("/cleaner");
    await expect(page).toHaveURL(/\/cleaner$/);
  });

  test("Cooker can only reach /kitchen, not /receptionist, /cleaner, /staff, /rooms, /reports", async ({ page }) => {
    await login(page, SEEDED_USERS.cooker.email, SEEDED_USERS.cooker.password, "/kitchen");

    for (const route of ["/receptionist", "/cleaner", "/staff", "/rooms", "/reports"]) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/unassigned$/);
    }

    await page.goto("/kitchen");
    await expect(page).toHaveURL(/\/kitchen$/);
  });
});

test.describe("The /unassigned access-denied page", () => {
  test("explains which role was denied and offers a way back", async ({ page }) => {
    await login(page, SEEDED_USERS.cleaner.email, SEEDED_USERS.cleaner.password, "/cleaner");

    await page.goto("/kitchen");
    await expect(page).toHaveURL(/\/unassigned$/);

    await expect(page.getByText("Access Denied")).toBeVisible();
    await expect(page.getByText("Cleaner", { exact: true })).toBeVisible();
  });

  test("'Return to Staff Portal' sends the user back to their own home page", async ({ page }) => {
    await login(page, SEEDED_USERS.cleaner.email, SEEDED_USERS.cleaner.password, "/cleaner");

    await page.goto("/kitchen");
    await expect(page).toHaveURL(/\/unassigned$/);

    await page.getByRole("link", { name: /return to staff portal/i }).click();
    await expect(page).toHaveURL(/\/cleaner$/);
  });

  test("'Sign Out' from the access-denied page ends the session", async ({ page }) => {
    await login(page, SEEDED_USERS.cleaner.email, SEEDED_USERS.cleaner.password, "/cleaner");

    await page.goto("/kitchen");
    await expect(page).toHaveURL(/\/unassigned$/);

    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    await page.goto("/cleaner");
    await expect(page).toHaveURL(/\/login$/);
  });
});
