import { test, expect } from "@playwright/test";
import { SEEDED_USERS } from "../fixtures/credentials";
import { login, submitLogin } from "../fixtures/actions";

test.describe("Login form — client-side validation", () => {
  test("rejects an invalid email format before hitting the network", async ({ page }) => {
    let signInRequested = false;
    await page.route("**/api/auth/sign-in/email", (route) => {
      signInRequested = true;
      route.continue();
    });

    await submitLogin(page, "not-an-email", "somepassword");

    await expect(page.getByText("Invalid email format")).toBeVisible();
    expect(page.url()).toContain("/login");
    expect(signInRequested).toBe(false);
  });

  test("tolerates a stray leading/trailing space in the email (browser sanitizes type=email inputs)", async ({ page }) => {
    // <input type="email"> strips surrounding whitespace per the HTML value
    // sanitization algorithm before zod ever sees it, so this still logs in.
    await login(page, `  ${SEEDED_USERS.owner.email}  `, SEEDED_USERS.owner.password, SEEDED_USERS.owner.homePath);
  });

  test("rejects an empty password", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(SEEDED_USERS.owner.email);
    await page.getByRole("button", { name: /sign in/i }).click();

    await expect(page.getByText("Password is required")).toBeVisible();
    expect(page.url()).toContain("/login");
  });

  test("does not treat a script/SQL-injection string as valid input", async ({ page }) => {
    let signInRequested = false;
    await page.route("**/api/auth/sign-in/email", (route) => {
      signInRequested = true;
      route.continue();
    });

    await submitLogin(page, `' OR 1=1 --`, `' OR 1=1 --`);

    await expect(page.getByText("Invalid email format")).toBeVisible();
    expect(signInRequested).toBe(false);
  });
});

test.describe("Login form — authentication outcomes", () => {
  test("shows an error and stays on /login for a wrong password", async ({ page }) => {
    await submitLogin(page, SEEDED_USERS.owner.email, "definitely-the-wrong-password");

    await expect(page.getByText(/invalid email or password/i)).toBeVisible();
    expect(page.url()).toContain("/login");
  });

  test("shows the same error for a non-existent email (no account-existence leak)", async ({ page }) => {
    await submitLogin(page, "no-such-user@hotel.com", "whatever-password");
    const noAccountError = await page.getByText(/invalid email or password/i).textContent();

    await page.reload();
    await submitLogin(page, SEEDED_USERS.owner.email, "definitely-the-wrong-password");
    const wrongPasswordError = await page.getByText(/invalid email or password/i).textContent();

    expect(noAccountError).toEqual(wrongPasswordError);
  });

  test("shows the disabled/loading state while a login request is in flight", async ({ page }) => {
    await page.route("**/api/auth/sign-in/email", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await route.continue();
    });

    await page.goto("/login");
    await page.getByLabel("Email").fill(SEEDED_USERS.owner.email);
    await page.getByLabel("Password").fill(SEEDED_USERS.owner.password);

    const submitButton = page.getByRole("button", { name: /sign in|authenticating/i });
    await submitButton.click();

    await expect(page.getByText("Authenticating...")).toBeVisible();
    await expect(submitButton).toBeDisabled();

    await page.waitForURL(`**${SEEDED_USERS.owner.homePath}`);
  });

  for (const [key, user] of Object.entries(SEEDED_USERS)) {
    test(`logs in as ${key} (${user.role}) and lands on ${user.homePath}`, async ({ page }) => {
      await login(page, user.email, user.password, user.homePath);

      await expect(page).toHaveURL(new RegExp(`${user.homePath}$`));
      await expect(page.getByText(new RegExp(`^${user.role}\\s*•`))).toBeVisible();
    });
  }

  test("session survives a full page reload", async ({ page }) => {
    const user = SEEDED_USERS.receptionist;
    await login(page, user.email, user.password, user.homePath);

    await page.reload();

    await expect(page).toHaveURL(new RegExp(`${user.homePath}$`));
    await expect(page.getByText(new RegExp(`^${user.role}\\s*•`))).toBeVisible();
  });

  test("navigating straight to a role's home URL while logged in doesn't bounce to /login", async ({ page }) => {
    const user = SEEDED_USERS.cooker;
    await login(page, user.email, user.password, user.homePath);

    await page.goto(user.homePath);
    await expect(page).toHaveURL(new RegExp(`${user.homePath}$`));
  });
});

test.describe("Login form — password visibility toggle", () => {
  test("masks the password by default and reveals it on toggle", async ({ page }) => {
    await page.goto("/login");
    const passwordInput = page.getByLabel("Password");
    await passwordInput.fill("supersecret");
    await expect(passwordInput).toHaveAttribute("type", "password");

    // The show/hide toggle is the immediate-parent's <button> sibling of
    // the password input (it has no accessible name of its own, and
    // page-level `div.relative` wrappers aren't unique, so scope tightly).
    await passwordInput.locator("xpath=parent::div").locator("button").click();

    await expect(passwordInput).toHaveAttribute("type", "text");
  });
});

test.describe("Already-authenticated redirect", () => {
  test("visiting /login while logged in redirects to the user's home page", async ({ page }) => {
    const user = SEEDED_USERS.manager;
    await login(page, user.email, user.password, user.homePath);

    await page.goto("/login");

    await expect(page).toHaveURL(new RegExp(`${user.homePath}$`));
  });
});

test.describe("Logout", () => {
  test("signing out clears the session and blocks further access to protected pages", async ({ page }) => {
    const user = SEEDED_USERS.cleaner;
    await login(page, user.email, user.password, user.homePath);

    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    await page.goto(user.homePath);
    await expect(page).toHaveURL(/\/login$/);
  });

  test("the login form is shown (not redirected) after logging out", async ({ page }) => {
    const user = SEEDED_USERS.cleaner;
    await login(page, user.email, user.password, user.homePath);

    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();
  });
});
