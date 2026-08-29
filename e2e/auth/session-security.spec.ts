import { test, expect } from "@playwright/test";
import { SEEDED_USERS, SPARE_USER } from "../fixtures/credentials";
import { login, waitUntilLoggedOut } from "../fixtures/actions";
import { setStaffActive, countSessionsForStaff, testDb } from "../fixtures/db";

test.describe("Session cookie attributes", () => {
  test("the session cookie is httpOnly, SameSite=Lax, and unreadable from JS", async ({ page, context }) => {
    const user = SEEDED_USERS.owner;
    await login(page, user.email, user.password, user.homePath);

    const cookies = await context.cookies();
    const sessionCookie = cookies.find((c) => c.name.includes("session_token"));

    expect(sessionCookie).toBeDefined();
    expect(sessionCookie!.httpOnly).toBe(true);
    expect(sessionCookie!.sameSite).toBe("Lax");

    const clientVisibleCookies = await page.evaluate(() => document.cookie);
    expect(clientVisibleCookies).not.toContain("session_token");
  });

  test("no session cookie exists before logging in", async ({ page, context }) => {
    await page.goto("/login");
    const cookies = await context.cookies();
    expect(cookies.find((c) => c.name.includes("session_token"))).toBeUndefined();
  });
});

test.describe("Independent sessions", () => {
  test("signing out in one browser context does not affect another session for the same account", async ({ browser }) => {
    const user = SEEDED_USERS.manager;
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();

    try {
      const pageA = await contextA.newPage();
      const pageB = await contextB.newPage();

      await login(pageA, user.email, user.password, user.homePath);
      await login(pageB, user.email, user.password, user.homePath);

      await pageA.getByRole("button", { name: /sign out/i }).click();
      await pageA.waitForURL("**/login");

      await pageB.reload();
      await expect(pageB).toHaveURL(new RegExp(`${user.homePath}$`));
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });
});

// These tests mutate the shared SPARE_USER's is_active flag and session
// rows, so they must not run concurrently with each other.
test.describe("Deactivation revokes access", () => {
  test.describe.configure({ mode: "serial" });

  test.afterEach(async () => {
    await setStaffActive(SPARE_USER.staffId, true);
  });

  test("a deactivated account's correct password fails with the same error text as a wrong password (no deactivation-status leak)", async ({ page }) => {
    await setStaffActive(SPARE_USER.staffId, false);

    await page.goto("/login");
    await page.getByLabel("Email").fill(SPARE_USER.email);
    await page.getByLabel("Password").fill(SPARE_USER.password);
    await page.getByRole("button", { name: /sign in/i }).click();
    const deactivatedError = await page.getByText(/invalid email or password/i).textContent();

    await page.reload();
    await page.getByLabel("Email").fill(SPARE_USER.email);
    await page.getByLabel("Password").fill("definitely-the-wrong-password");
    await page.getByRole("button", { name: /sign in/i }).click();
    const wrongPasswordError = await page.getByText(/invalid email or password/i).textContent();

    expect(deactivatedError).toEqual(wrongPasswordError);
  });

  test("an out-of-band deactivation (is_active flipped directly in the DB) eventually blocks access", async ({ page }) => {
    // proxy.ts's auth gate reads only Better Auth's signed session cookie
    // cache (see e2e/fixtures/actions.ts:waitUntilLoggedOut) — it never
    // touches the DB — so this can take up to the real cookieCache.maxAge
    // (60s, lib/auth-server.ts) before lib/auth.ts's is_active re-check on
    // the full session read ever gets a chance to run.
    test.slow();

    await login(page, SPARE_USER.email, SPARE_USER.password, SPARE_USER.homePath);

    await setStaffActive(SPARE_USER.staffId, false);

    await waitUntilLoggedOut(page, SPARE_USER.homePath, 75_000);
  });

  test("re-activating the account restores access on the next login", async ({ page }) => {
    await setStaffActive(SPARE_USER.staffId, false);

    await page.goto("/login");
    await page.getByLabel("Email").fill(SPARE_USER.email);
    await page.getByLabel("Password").fill(SPARE_USER.password);
    await page.getByRole("button", { name: /sign in/i }).click();
    // A deactivated account with the correct password must fail exactly
    // like a wrong password/email (session.create.before in
    // lib/auth-server.ts throws the same INVALID_EMAIL_OR_PASSWORD error) —
    // otherwise a distinguishable error lets a deactivated employee (or an
    // attacker with their correct password) confirm the account exists and
    // the password is right.
    await expect(page.getByText(/invalid email or password/i)).toBeVisible();

    await setStaffActive(SPARE_USER.staffId, true);

    await page.reload();
    await page.getByLabel("Email").fill(SPARE_USER.email);
    await page.getByLabel("Password").fill(SPARE_USER.password);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(`**${SPARE_USER.homePath}`);
  });

  test("an admin deactivating the account via the staff API deletes its session rows, and access is eventually revoked", async ({ browser }) => {
    test.slow();

    const ownerContext = await browser.newContext();
    const spareContext = await browser.newContext();

    try {
      const ownerPage = await ownerContext.newPage();
      const sparePage = await spareContext.newPage();

      await login(ownerPage, SEEDED_USERS.owner.email, SEEDED_USERS.owner.password, SEEDED_USERS.owner.homePath);
      await login(sparePage, SPARE_USER.email, SPARE_USER.password, SPARE_USER.homePath);

      expect(await countSessionsForStaff(SPARE_USER.staffId)).toBeGreaterThan(0);

      const response = await ownerPage.request.patch(`/api/staff/${SPARE_USER.staffId}`, {
        data: { is_active: false },
      });
      expect(response.ok()).toBe(true);

      // The PATCH handler deletes the spare user's session rows outright,
      // rather than just flipping a flag that gets re-checked later — but
      // the browser's cookie-cached session is still honored until it
      // expires (see waitUntilLoggedOut), so the row deletion is what
      // guarantees revocation is permanent, not what makes it instant.
      expect(await countSessionsForStaff(SPARE_USER.staffId)).toBe(0);

      await waitUntilLoggedOut(sparePage, SPARE_USER.homePath, 75_000);
    } finally {
      await ownerContext.close();
      await spareContext.close();
      await testDb.staff.update({
        where: { staff_id: SPARE_USER.staffId },
        data: { is_active: true },
      });
    }
  });
});
