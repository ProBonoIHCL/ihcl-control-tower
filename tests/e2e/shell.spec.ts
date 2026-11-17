import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const routes: [string, string | RegExp][] = [
  ["/", /^Good (morning|afternoon|evening), /],
  ["/my-work", "My Work"],
  ["/projects", "Projects"],
  ["/team", "Team"],
  ["/settings", "Settings"],
];

// M01 shell assertions are preserved; authenticated access is now their
// prerequisite. Accounts exist only in the disposable test database.
test.beforeEach(async ({ page }, testInfo) => {
  const response = await page.request.post("/api/auth/sign-in/email", {
    headers: {
      origin: "http://127.0.0.1:3100",
      "x-real-ip": `192.0.2.${testInfo.project.name === "desktop" ? 30 : 31}`,
    },
    data: {
      email: process.env.E2E_USER_EMAIL,
      password: process.env.E2E_PASSWORD,
    },
  });
  expect(response.status()).toBe(200);
});

test("all primary routes render, fit the viewport and have no detected accessibility violations", async ({
  page,
}) => {
  for (const [route, title] of routes) {
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole("heading", {
        name: title,
        exact: typeof title === "string",
        level: 1,
      }),
    ).toBeVisible();
    await expect(page.getByText("Foundation preview")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(results.violations, `Accessibility on ${route}`).toEqual([]);
  }
});

test("navigation works and the active section is identified", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  if (isMobile)
    await page.getByRole("button", { name: "Open navigation" }).click();
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await navigation.getByRole("link", { name: "Projects", exact: true }).click();
  await expect(page).toHaveURL("/projects");
  await expect(
    page.getByRole("heading", { level: 1, name: "Projects" }),
  ).toBeVisible();
  if (isMobile) {
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  await expect(
    page
      .getByRole("navigation")
      .getByRole("link", { name: "Projects", exact: true }),
  ).toHaveAttribute("aria-current", "page");
});

test("mobile drawer supports keyboard dismissal, focus return and close button", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Mobile-only drawer");
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Open navigation" });
  await trigger.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole("button", { name: "Close navigation" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
});

test("database unavailability returns a truthful, minimal 503", async ({
  request,
}) => {
  const response = await request.get("http://127.0.0.1:3101/api/health");
  expect(response.status()).toBe(503);
  expect(await response.json()).toEqual({ status: "unavailable" });
  expect(response.headers()["cache-control"]).toBe("no-store");
});

test("unknown pages return 404", async ({ page }) => {
  expect((await page.goto("/not-a-workspace-section"))?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
});

test("home dashboard leads to the personal workspace", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.screenshot({
    path: testInfo.outputPath("home.png"),
    fullPage: true,
  });
  const overview = page.getByRole("region", {
    name: "My Work overview",
    exact: true,
  });
  await expect(
    overview.getByRole("tablist", { name: "My Work" }),
  ).toBeVisible();
  await overview.getByRole("link", { name: "View all" }).click();
  await expect(page).toHaveURL("/my-work");
  await expect(
    page
      .getByRole("region", { name: "Needs my action", exact: true })
      .getByRole("heading", { name: /^Needs my action/ }),
  ).toBeVisible();
});

test("idle employee and administrator pages do not repeatedly reload", async ({
  page,
}) => {
  test.setTimeout(120000);
  for (const [email, paths] of [
    [process.env.E2E_USER_EMAIL!, ["/", "/projects", "/team"]],
    [process.env.E2E_ADMIN_EMAIL!, ["/", "/settings/users", "/settings/teams"]],
  ] as const) {
    const response = await page.request.post("/api/auth/sign-in/email", {
      headers: { origin: "http://127.0.0.1:3100", "x-real-ip": "192.0.2.37" },
      data: { email, password: process.env.E2E_PASSWORD },
    });
    expect(response.status()).toBe(200);
    for (const path of paths) {
      expect((await page.goto(path))?.status()).toBe(200);
      // Development HMR can keep a connection open after the page is ready.
      // Observe the rendered page without waiting for global network silence.
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const documentElement = await page.locator("html").elementHandle();
      let navigations = 0;
      const observe = () => {
        navigations++;
      };
      page.on("framenavigated", observe);
      try {
        // A real idle period catches rapid reloads outside the task timer UI.
        await page.waitForTimeout(5000);
        expect(navigations, `Unexpected reload on ${path}`).toBe(0);
        expect(
          await documentElement!.evaluate((node) => node.isConnected),
        ).toBe(true);
      } finally {
        page.off("framenavigated", observe);
        await documentElement?.dispose();
      }
    }
  }
});
