import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const origin = "http://127.0.0.1:3100";
async function signIn(page: Page, email: string, ip: number) {
  const r = await page.request.post("/api/auth/sign-in/email", {
    headers: { origin, "x-real-ip": `198.51.100.${ip}` },
    data: { email, password: process.env.E2E_PASSWORD },
  });
  expect(r.status()).toBe(200);
  return (await (await page.request.get("/api/auth/get-session")).json()).user;
}
async function openInbox(page: Page, isMobile: boolean) {
  // The header bell is visible on every viewport.
  await page.goto("/my-work");
  await page
    .getByRole("banner")
    .getByRole("link", { name: /^Notifications/ })
    .click();
  await expect(page).toHaveURL(/\/notifications/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Notifications" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    `no horizontal overflow (${isMobile ? "mobile" : "desktop"})`,
  ).toBe(true);
}
const item = (page: Page, title: string, kind: string) =>
  page
    .getByRole("region", { name: "Notifications list" })
    .getByRole("listitem")
    .filter({ hasText: kind })
    .filter({ hasText: title });

test("assignment, acknowledgement, execution, submission and review notify the right people and keep read state", async ({
  page,
  browser,
  isMobile,
}, testInfo) => {
  test.setTimeout(150000);
  const employeeContext = await browser.newContext({
      baseURL: origin,
      viewport: page.viewportSize(),
      isMobile,
      hasTouch: isMobile,
    }),
    employee = await employeeContext.newPage();
  try {
    await signIn(page, process.env.E2E_MANAGER_EMAIL!, 171);
    const user = await signIn(employee, process.env.E2E_USER_EMAIL!, 172);
    const made = await page.request.post("/api/projects", {
      headers: { origin },
      data: {
        name: `Notification journey ${testInfo.project.name}`,
        targetDate: "2026-12-31",
      },
    });
    expect(made.status()).toBe(201);
    const { id } = await made.json();
    const version = async () =>
      (await (await page.request.get(`/api/projects/${id}`)).json()).project
        .version;
    expect(
      (
        await page.request.post(`/api/projects/${id}`, {
          headers: { origin },
          data: {
            action: "add_member",
            userId: user.id,
            version: await version(),
          },
        })
      ).status(),
    ).toBe(200);
    const title = `Notified brief ${testInfo.project.name} ${Date.now()}`;
    const task = await page.request.post(`/api/projects/${id}/tasks`, {
      headers: { origin },
      data: { title, version: await version() },
    });
    expect(task.status()).toBe(201);
    const { id: taskId } = await task.json();
    expect(
      (
        await page.request.post(
          `/api/projects/${id}/tasks/${taskId}/assignment`,
          {
            headers: { origin },
            data: {
              action: "assign",
              assigneeId: user.id,
              version: await version(),
            },
          },
        )
      ).status(),
    ).toBe(200);

    // Employee: the bell reflects a genuine unread count and leads to the inbox.
    await employee.goto("/my-work");
    await expect(
      employee
        .getByRole("banner")
        .getByRole("link", { name: /^Notifications, \d+ unread$/ }),
    ).toBeVisible();
    await openInbox(employee, isMobile);
    const assigned = item(employee, title, "New task assigned");
    await expect(assigned).toHaveAccessibleName(/^Unread: /);
    expect(
      (await new AxeBuilder({ page: employee }).analyze()).violations,
    ).toEqual([]);
    await employee.screenshot({
      path: testInfo.outputPath("notifications.png"),
      fullPage: true,
    });
    // Opening marks it read but changes nothing else: the task is still pending.
    await assigned.getByRole("button", { name: "Open task" }).click();
    await expect(employee).toHaveURL(`/projects/${id}/tasks/${taskId}`, {
      // The first visit compiles the task page when run against `next dev`.
      timeout: 30000,
    });
    await employee.goto("/notifications?filter=unread");
    await expect(item(employee, title, "New task assigned")).toHaveCount(0);
    const ownership = employee.getByRole("region", {
      name: "Task assignment",
      exact: true,
    });
    await employee.goto(`/projects/${id}/tasks/${taskId}`);
    await expect(ownership.getByText("Pending Acceptance")).toBeVisible();

    // Acknowledge, execute and submit through the normal workflow.
    await ownership
      .getByRole("button", { name: "Accept assignment", exact: true })
      .click();
    await expect(
      ownership.getByText("Accepted", { exact: true }),
    ).toBeVisible();
    const lifecycle = employee.getByRole("region", {
      name: "Task lifecycle",
      exact: true,
    });
    await lifecycle
      .getByRole("button", { name: "Start work", exact: true })
      .click();
    const submit = lifecycle.getByRole("form", {
      name: "Submit work for review",
    });
    await submit
      .getByLabel("Submission note", { exact: true })
      .fill("Ready for review.");
    await submit
      .getByRole("button", { name: "Submit for review", exact: true })
      .click();
    await expect(lifecycle.getByText(/next action is with/)).toBeVisible();

    // Manager (reviewer by default) is told, reviews from the task page.
    await openInbox(page, isMobile);
    const submitted = item(page, title, "Work submitted for review");
    await expect(submitted).toBeVisible();
    await submitted.getByRole("button", { name: "Open task" }).click();
    await expect(page).toHaveURL(`/projects/${id}/tasks/${taskId}`, {
      // The first visit compiles the task page when run against `next dev`.
      timeout: 30000,
    });
    await page
      .getByRole("region", { name: "Task lifecycle", exact: true })
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await expect(page.getByText(/Completed on/).first()).toBeVisible();

    // Employee: approval arrives; read state toggles and survives a refresh.
    await openInbox(employee, isMobile);
    const approved = item(employee, title, "Submission approved");
    await expect(approved).toHaveAccessibleName(/^Unread: /);
    await approved.getByRole("button", { name: "Mark as read" }).click();
    await expect(approved).toHaveAccessibleName(/^Submission approved$/);
    await employee.reload();
    await expect(approved).toHaveAccessibleName(/^Submission approved$/);
    await approved.getByRole("button", { name: "Mark as unread" }).click();
    await expect(approved).toHaveAccessibleName(/^Unread: /);
    await employee
      .getByRole("button", { name: "Mark all as read", exact: true })
      .click();
    await expect(approved).toHaveAccessibleName(/^Submission approved$/);
    await expect(
      employee.getByRole("banner").getByRole("link", { name: "Notifications" }),
    ).toBeVisible();
    // The manager's own inbox never shows the employee's notifications.
    await page.goto("/notifications");
    await expect(item(page, title, "Submission approved")).toHaveCount(0);
  } finally {
    await employeeContext.close();
  }
});

test("private pages, including notifications, are served with no-store private caching", async ({
  page,
}) => {
  await signIn(page, process.env.E2E_USER_EMAIL!, 173);
  for (const path of [
    "/notifications",
    "/notifications?filter=unread",
    "/",
    "/my-work",
    "/projects",
    "/team",
    "/settings",
    "/settings/profile",
  ]) {
    const response = await page.request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    const header = response.headers()["cache-control"] ?? "";
    console.log(`cache-control ${path}: ${header}`);
    // Never storable and never shareable, in every environment.
    expect(header, path).toContain("no-store");
    expect(header, path).not.toMatch(/public|s-maxage/);
    // Production serves the configured private-page policy exactly. `next dev`
    // replaces document headers with its own "no-store" (Next.js
    // server/base-server.js, development only), so the exact value applies to
    // production builds.
    if (process.env.E2E_SERVER_MODE !== "development")
      expect(header, path).toBe("no-store, private");
  }
  for (const api of ["/api/notifications", "/api/notifications/count"]) {
    const response = await page.request.get(api);
    expect(response.status(), api).toBe(200);
    expect(response.headers()["cache-control"], api).toBe("no-store, private");
  }
});
