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
test("scoped management dashboards drill into overdue work, reviews and blockers without exposing employee plans", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120000);
  const context = await browser.newContext({
    baseURL: origin,
    viewport: page.viewportSize(),
  });
  const employee = await context.newPage();
  try {
    const manager = await signIn(page, process.env.E2E_MANAGER_EMAIL!, 181);
    const user = await signIn(employee, process.env.E2E_USER_EMAIL!, 182);
    const r = await page.request.post("/api/projects", {
      headers: { origin },
      data: {
        name: `Reporting journey ${testInfo.project.name}`,
        targetDate: "2026-12-31",
      },
    });
    expect(r.status()).toBe(201);
    const { id } = await r.json();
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
    const yesterday = new Date();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const dueDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(yesterday);
    const create = async (title: string) => {
      const made = await page.request.post(`/api/projects/${id}/tasks`, {
        headers: { origin },
        data: { title, priority: "high", dueDate, version: await version() },
      });
      expect(made.status()).toBe(201);
      const { id: taskId } = await made.json();
      const path = `/api/projects/${id}/tasks/${taskId}`;
      expect(
        (
          await page.request.post(`${path}/assignment`, {
            headers: { origin },
            data: {
              action: "assign",
              assigneeId: user.id,
              version: await version(),
            },
          })
        ).status(),
      ).toBe(200);
      expect(
        (
          await employee.request.post(`${path}/assignment`, {
            headers: { origin },
            data: { action: "accept", version: await version() },
          })
        ).status(),
      ).toBe(200);
      expect(
        (
          await employee.request.post(`${path}/lifecycle`, {
            headers: { origin },
            data: { action: "start", version: await version() },
          })
        ).status(),
      ).toBe(200);
      return { path, url: `/projects/${id}/tasks/${taskId}` };
    };
    const title = `Review dashboard ${testInfo.project.name}`;
    const review = await create(title);
    expect(
      (
        await employee.request.post(`${review.path}/lifecycle`, {
          headers: { origin },
          data: {
            action: "submit",
            note: "Evidence ready",
            version: await version(),
          },
        })
      ).status(),
    ).toBe(200);
    const blockedTitle = `Blocked dashboard ${testInfo.project.name}`;
    const blocked = await create(blockedTitle);
    expect(
      (
        await employee.request.post(`${blocked.path}/blockers`, {
          headers: { origin },
          data: {
            action: "report",
            type: "information",
            reason: "Need the approved document.",
            resolverId: manager.id,
            version: await version(),
          },
        })
      ).status(),
    ).toBe(200);
    const dashboard = `/reports?projectId=${id}`;
    // An independently managed project makes department visibility distinct
    // from this Manager's scope, including when this test runs on its own.
    const unrelatedContext = await browser.newContext({ baseURL: origin });
    try {
      const unrelated = await unrelatedContext.newPage();
      await signIn(unrelated, process.env.E2E_OTHER_MANAGER_EMAIL!, 184);
      const created = await unrelated.request.post("/api/projects", {
        headers: { origin },
        data: {
          name: `Unrelated report ${testInfo.project.name}`,
          targetDate: "2026-12-31",
        },
      });
      expect(created.status()).toBe(201);
      const otherId = (await created.json()).id;
      expect(
        (await page.request.get(`/api/reports?projectId=${otherId}`)).status(),
      ).toBe(404);
    } finally {
      await unrelatedContext.close();
    }
    await page.goto(dashboard);
    await expect(
      page.getByRole("heading", { name: "Manager Dashboard", exact: true }),
    ).toBeVisible();
    const overview = page.getByRole("region", {
      name: "Report overview",
      exact: true,
    });
    await expect(
      overview.getByRole("link", { name: "Managed Projects 1", exact: true }),
    ).toBeVisible();
    await expect(
      overview.getByRole("link", { name: "Pending Reviews 1", exact: true }),
    ).toBeVisible();
    await overview
      .getByRole("link", { name: "Overdue Tasks 2", exact: true })
      .click();
    const records = page.getByRole("region", {
      name: "Report task records",
      exact: true,
    });
    await expect(
      records.getByRole("heading", { name: "Overdue Tasks (2)", exact: true }),
    ).toBeVisible();
    await records.getByRole("link", { name: title, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(review.url + "$"));
    await page
      .getByRole("region", { name: "Task lifecycle", exact: true })
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await expect(page.getByText(/Completed on/)).toBeVisible();
    await page.goto(dashboard);
    await expect(
      overview.getByRole("link", { name: "Pending Reviews 1", exact: true }),
    ).toHaveCount(0);
    await expect(
      overview.getByRole("link", { name: "Overdue Tasks 1", exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath("manager-dashboard.png"),
      fullPage: true,
    });
    const workload = page.getByRole("link", {
      name: "Employee workload",
      exact: true,
    });
    await workload.click();
    await expect(
      page.getByRole("table", {
        name: "Employee assignments and recorded work for the current organization calendar week",
        exact: true,
      }),
    ).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.waitForLoadState("networkidle");
    const html = await page.locator("html").elementHandle();
    let navigations = 0,
      serverReads = 0;
    const observe = () => navigations++;
    const reads = (request: import("@playwright/test").Request) => {
      if (
        request.url().includes("/reports") &&
        (request.isNavigationRequest() || request.headers()["rsc"])
      )
        serverReads++;
    };
    page.on("framenavigated", observe);
    page.on("request", reads);
    await page.waitForTimeout(2500);
    page.off("framenavigated", observe);
    page.off("request", reads);
    expect(navigations).toBe(0);
    expect(serverReads).toBe(0);
    expect(await html!.evaluate((node) => node.isConnected)).toBe(true);
    await html?.dispose();
    await page.screenshot({
      path: testInfo.outputPath("manager-workload.png"),
      fullPage: true,
    });
    await signIn(page, process.env.E2E_HEAD_EMAIL!, 183);
    const department = await (await page.request.get("/api/reports")).json();
    expect(department.totals.projects).toBeGreaterThan(1);
    await page.goto(dashboard);
    await expect(
      page.getByRole("heading", { name: "Department Dashboard", exact: true }),
    ).toBeVisible();
    await expect(
      overview.getByRole("link", { name: "Completed Tasks 1", exact: true }),
    ).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath("department-dashboard.png"),
      fullPage: true,
    });
    await overview
      .getByRole("link", { name: "Open Blockers 1", exact: true })
      .click();
    await records
      .getByRole("link", { name: blockedTitle, exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(blocked.url + "#blockers$"));
    await expect(
      page.getByRole("region", { name: "Task blockers", exact: true }),
    ).toContainText("Need the approved document.");
    await expect(
      page.getByRole("button", { name: "Resolve blocker", exact: true }),
    ).toHaveCount(0);
    await employee.goto("/reports");
    await expect(employee).toHaveURL(/\/my-work$/);
    expect(
      (
        await employee.request.get(
          `/api/reports?projectId=${id}&taskFilter=all&taskPage=2`,
        )
      ).status(),
    ).toBe(403);
    await expect(
      employee
        .getByRole("navigation", { name: "Main navigation", exact: true })
        .getByRole("link", { name: "Reports", exact: true }),
    ).toHaveCount(0);
  } finally {
    await context.close();
  }
});
