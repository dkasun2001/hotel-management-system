import type { Page } from "@playwright/test";

/**
 * Fills and submits the login form. Does not wait for the resulting
 * navigation — callers assert on whatever outcome they expect (a redirect,
 * an inline error, etc).
 */
export async function submitLogin(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
}

export async function login(page: Page, email: string, password: string, expectedPath: string) {
  await submitLogin(page, email, password);
  await page.waitForURL(`**${expectedPath}`);
}

export async function logout(page: Page) {
  await page.getByRole("button", { name: /sign out/i }).click();
  await page.waitForURL("**/login");
}

/**
 * Better Auth's session cookie cache (cookieCache.maxAge, lib/auth-server.ts)
 * means a session that was just invalidated server-side (is_active flipped,
 * session row deleted, etc.) can still authenticate for up to that TTL —
 * there's no client-side signal to await, so this polls by re-navigating
 * until the cache expires and the server re-checks the real session state.
 * Interval is deliberately coarse: this hits a single shared dev server
 * (see playwright.config.ts), and polling too aggressively here previously
 * saturated it enough to cause unrelated tests to time out.
 */
export async function waitUntilLoggedOut(page: Page, protectedPath: string, timeoutMs = 10_000) {
  const intervalMs = 5_000;
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    await page.goto(protectedPath);
    if (/\/login$/.test(page.url())) return;
    await page.waitForTimeout(intervalMs);
  }

  throw new Error(`Still authenticated at ${protectedPath} after ${timeoutMs}ms`);
}
