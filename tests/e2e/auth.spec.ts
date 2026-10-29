import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomBytes } from "node:crypto";

const origin = "http://127.0.0.1:3100";
const adminEmail = process.env.E2E_ADMIN_EMAIL!;
const userEmail = process.env.E2E_USER_EMAIL!;
const password = process.env.E2E_PASSWORD!;
async function apiSignIn(page: Page, email: string, credential = password) {
  const response = await page.request.post("/api/auth/sign-in/email", {
    headers: {
      origin,
      "x-real-ip": `192.0.2.${Math.floor(Math.random() * 100) + 100}`,
    },
    data: { email, password: credential },
  });
  expect(response.status()).toBe(200);
}
test("private routes redirect unauthenticated visitors and login is accessible on mobile", async ({
  page,
}, testInfo) => {
  for (const path of [
    "/",
    "/my-work",
    "/projects",
    "/team",
    "/reports",
    "/settings",
    "/settings/users",
    "/settings/password",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL("/login");
  }
  await expect(
    page.getByRole("heading", { name: "Sign in to your workspace" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath("login.png"),
    fullPage: true,
  });
  await page
    .getByLabel("Password", { exact: true })
    .fill("not-a-real-credential");
  await page
    .getByRole("button", { name: "Show password", exact: true })
    .click();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute(
    "type",
    "text",
  );
});

test("login reports invalid credentials safely, persists across refresh and logs out", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(userEmail);
  await page.getByLabel("Password", { exact: true }).fill("incorrect-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("form", { name: "Sign in" }).getByRole("alert"),
  ).toContainText("Unable to sign in");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL("/");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Account menu for Test User" }),
  ).toBeVisible();
  await page.goto("/projects");
  await page
    .getByRole("button", { name: "Account menu for Test User" })
    .click();
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL("/login");
  await page.goBack();
  await expect(page).toHaveURL("/login");
  await page.goto("/projects");
  await expect(page).toHaveURL("/login");
});

test("ordinary users cannot access administration by page or direct API", async ({
  page,
}) => {
  await apiSignIn(page, userEmail);
  await page.goto("/settings/users");
  await expect(page).toHaveURL("/settings");
  await expect(
    page.getByRole("heading", { name: "Settings", exact: true }),
  ).toBeVisible();
  expect((await page.request.get("/api/users")).status()).toBe(403);
  const session = await (
    await page.request.get("/api/auth/get-session")
  ).json();
  expect(
    (
      await page.request.post(`/api/users/${session.user.id}`, {
        headers: { origin },
        data: {
          action: "reset-password",
          password: randomBytes(24).toString("hex"),
        },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await page.request.post("/api/auth/admin/set-role", {
        headers: { origin },
        data: { userId: session.user.id, role: "admin" },
      })
    ).status(),
  ).toBe(404);
  expect(
    (
      await page.request.post("/api/users", {
        headers: { origin },
        data: {
          name: "Forbidden",
          email: "forbidden@control-tower.test",
          password,
        },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await page.request.post("/api/auth/admin/impersonate-user", {
        headers: { origin },
        data: {},
      })
    ).status(),
  ).toBe(404);
  expect(
    (
      await page.request.post("/api/auth/sign-up/email", {
        headers: { origin },
        data: {},
      })
    ).status(),
  ).toBe(404);
});

test("administrator provisions an independent account, resets credentials and disables access", async ({
  page,
  browser,
}, testInfo) => {
  const email = `journey-${testInfo.project.name}@control-tower.test`;
  const initialPassword = randomBytes(24).toString("hex");
  const replacement = randomBytes(24).toString("hex");
  await apiSignIn(page, adminEmail);
  await page.goto("/settings/users");
  await page.getByText("Create user account", { exact: true }).click();
  const create = page.getByRole("form", {
    name: "Create user account",
    exact: true,
  });
  await create.getByLabel("Full name", { exact: true }).fill("Journey User");
  await create.getByLabel("Email", { exact: true }).fill(email);
  await create
    .getByLabel("Initial password", { exact: true })
    .fill(initialPassword);
  await create
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Account created");
  await expect(
    create.getByLabel("Initial password", { exact: true }),
  ).toHaveValue("");
  const context = await browser.newContext({ baseURL: origin });
  const employee = await context.newPage();
  try {
    await apiSignIn(employee, email, initialPassword);
    await employee.goto("/");
    await expect(
      employee.getByRole("button", { name: "Account menu for Journey User" }),
    ).toBeVisible();
    const beforeRecovery = (await context.cookies())
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
    await page
      .getByRole("button", { name: `Reset password for ${email}`, exact: true })
      .click();
    const reset = page.getByRole("form", {
      name: `Reset password for ${email}`,
      exact: true,
    });
    await reset
      .getByLabel("Replacement password", { exact: true })
      .fill(replacement);
    await reset
      .getByRole("button", { name: "Save replacement password" })
      .click();
    await expect(page.getByRole("status")).toContainText(
      "All sessions were revoked",
    );
    const recoveredSessionPage = await employee.request.get("/my-work", {
      headers: { cookie: beforeRecovery },
      maxRedirects: 0,
    });
    expect(recoveredSessionPage.status()).toBe(307);
    expect(recoveredSessionPage.headers().location).toContain("/login");
    expect(
      (
        await employee.request.get("/api/users", {
          headers: { cookie: beforeRecovery },
        })
      ).status(),
    ).toBe(401);
    expect(
      (
        await employee.request.post("/api/auth/change-password", {
          headers: { origin, cookie: beforeRecovery },
          data: {
            currentPassword: initialPassword,
            newPassword: randomBytes(24).toString("hex"),
          },
        })
      ).status(),
    ).toBe(401);
    await employee.reload();
    await expect(employee).toHaveURL("/login");
    await apiSignIn(employee, email, replacement);
    const beforeDisabling = (await context.cookies())
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
    expect((await employee.request.get("/api/users")).status()).toBe(403);
    page.once("dialog", (dialog) => dialog.accept());
    await page
      .getByRole("button", {
        name: `Disable account for ${email}`,
        exact: true,
      })
      .click();
    await expect(page.getByRole("status")).toContainText("Account disabled");
    for (const route of [
      "/",
      "/my-work",
      "/projects",
      "/team",
      "/reports",
      "/settings",
      "/settings/password",
      "/settings/users",
    ]) {
      const response = await employee.request.get(route, {
        headers: { cookie: beforeDisabling },
        maxRedirects: 0,
      });
      expect(response.status(), `Disabled session on ${route}`).toBe(307);
      expect(response.headers().location).toContain("/login");
    }
    expect(
      (
        await employee.request.get("/api/users", {
          headers: { cookie: beforeDisabling },
        })
      ).status(),
    ).toBe(401);
    expect(
      (
        await employee.request.post("/api/auth/change-password", {
          headers: { origin, cookie: beforeDisabling },
          data: {
            currentPassword: replacement,
            newPassword: randomBytes(24).toString("hex"),
          },
        })
      ).status(),
    ).toBe(401);
    await employee.goto("/");
    await expect(employee).toHaveURL("/login");
    expect(
      (
        await employee.request.post("/api/auth/sign-in/email", {
          headers: { origin, "x-real-ip": "203.0.113.55" },
          data: { email, password: replacement },
        })
      ).status(),
    ).toBe(401);
    await page
      .getByRole("button", {
        name: `Reactivate account for ${email}`,
        exact: true,
      })
      .click();
    await expect(page.getByRole("status")).toContainText("Account reactivated");
    await apiSignIn(employee, email, replacement);
    await employee.goto("/settings/password");
    await employee
      .getByLabel("Current password", { exact: true })
      .fill(replacement);
    await employee
      .getByLabel("New password", { exact: true })
      .fill(initialPassword);
    await employee
      .getByLabel("Confirm new password", { exact: true })
      .fill(initialPassword);
    await employee
      .getByRole("button", { name: "Update password", exact: true })
      .click();
    await expect(employee.getByRole("status")).toContainText(
      "Password changed",
    );
  } finally {
    await context.close();
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("user-administration.png"),
    fullPage: true,
  });
});
