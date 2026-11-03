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
test("personal workspace supports acknowledgement, planning, timing and the review cycle without changing commitments", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120000);
  const employeeContext = await browser.newContext({
      baseURL: origin,
      viewport: page.viewportSize(),
      timezoneId: "America/New_York",
    }),
    employee = await employeeContext.newPage();
  try {
    await signIn(page, process.env.E2E_MANAGER_EMAIL!, 161);
    const user = await signIn(employee, process.env.E2E_USER_EMAIL!, 162);
    const made = await page.request.post("/api/projects", {
      headers: { origin },
      data: {
        name: `Daily workspace ${testInfo.project.name}`,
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
    const title = `Workspace delivery ${testInfo.project.name}`,
      task = await page.request.post(`/api/projects/${id}/tasks`, {
        headers: { origin },
        data: {
          title,
          priority: "critical",
          dueDate: "2026-11-03",
          version: await version(),
        },
      });
    expect(task.status()).toBe(201);
    const { id: taskId } = await task.json(),
      api = `/api/projects/${id}/tasks/${taskId}`,
      url = `/projects/${id}/tasks/${taskId}`;
    expect(
      (
        await page.request.post(`${api}/assignment`, {
          headers: { origin },
          data: {
            action: "assign",
            assigneeId: user.id,
            version: await version(),
          },
        })
      ).status(),
    ).toBe(200);
    await employee.goto("/my-work");
    const needs = employee.getByRole("region", {
        name: "Needs My Action",
        exact: true,
      }),
      item = needs.getByRole("article").filter({
        has: employee.getByRole("link", { name: title, exact: true }),
      });
    await expect(item).toContainText("Acknowledge assignment");
    await item
      .getByRole("button", { name: "Accept assignment", exact: true })
      .click();
    await expect(item).toContainText("Ready to Start");
    await item.getByRole("button", { name: "Start Work", exact: true }).click();
    await expect(item).toContainText("In Progress");
    await item.getByText("Plan this task", { exact: true }).click();
    expect(
      (
        await page.request.post(`/api/projects/${id}/tasks`, {
          headers: { origin },
          data: { title: "Separate planning change", version: await version() },
        })
      ).status(),
    ).toBe(201);
    const stale = employee.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname === "/api/my-work/plan",
    );
    await item
      .getByRole("button", { name: "Plan for today", exact: true })
      .click();
    expect((await stale).status()).toBe(409);
    await expect(item.getByRole("alert")).toContainText(
      "Refresh before retrying",
    );
    await expect(
      item.getByRole("button", { name: "Plan for today", exact: true }),
    ).toBeEnabled();
    const before = await (await employee.request.get(api)).json();
    await item
      .getByRole("button", { name: "Plan for today", exact: true })
      .click();
    const plan = employee.getByRole("region", {
      name: "Today's Plan",
      exact: true,
    });
    await expect(
      plan.getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
    const after = await (await employee.request.get(api)).json();
    expect(after.task).toEqual(before.task);
    expect(after.project.version).toBe(before.project.version);
    expect(after.time.active).toBeNull();
    await employee.reload();
    await expect(
      plan.getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
    await item
      .getByRole("button", { name: "Start timer", exact: true })
      .click();
    const timer = employee.getByRole("region", {
      name: "My work timer",
      exact: true,
    });
    await expect(
      timer.getByRole("button", { name: "Pause timer", exact: true }),
    ).toBeVisible();
    const html = await employee.locator("html").elementHandle();
    let navigations = 0;
    const observe = () => navigations++;
    employee.on("framenavigated", observe);
    await employee.waitForTimeout(1500);
    employee.off("framenavigated", observe);
    expect(navigations).toBe(0);
    expect(await html!.evaluate((node) => node.isConnected)).toBe(true);
    await html?.dispose();
    await timer
      .getByRole("button", { name: "Pause timer", exact: true })
      .click();
    await expect(
      timer.getByRole("button", { name: "Resume timer", exact: true }),
    ).toBeVisible();
    await timer
      .getByRole("button", { name: "Resume timer", exact: true })
      .click();
    await expect(
      timer.getByRole("button", { name: "Pause timer", exact: true }),
    ).toBeVisible();
    await timer
      .getByRole("button", { name: "Stop timer", exact: true })
      .click();
    await expect(
      timer.getByText("No Running or Paused timer.", { exact: true }),
    ).toBeVisible();
    expect(
      (await (await employee.request.get("/api/my-work")).json()).time
        .todayMilliseconds,
    ).toBeGreaterThan(1000);
    expect(
      (await new AxeBuilder({ page: employee }).analyze()).violations,
    ).toEqual([]);
    expect(
      await employee.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await employee.screenshot({
      path: testInfo.outputPath("employee-workspace.png"),
      fullPage: true,
    });
    await employee.goto("/my-work?q=ignored&q=Workspace&status=in_progress");
    const active = employee.getByRole("region", {
      name: "My Active Tasks",
      exact: true,
    });
    await expect(
      active.getByLabel("Search my active tasks", { exact: true }),
    ).toHaveValue("Workspace");
    await expect(
      active.getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
    await active
      .getByLabel("Search my active tasks", { exact: true })
      .fill("No matching personal work");
    await active
      .getByRole("button", { name: "Filter tasks", exact: true })
      .click();
    await expect(
      active.getByText("No active tasks match these filters.", { exact: true }),
    ).toBeVisible();
    await employee.goto(url);
    const lifecycle = employee.getByRole("region", {
      name: "Task lifecycle",
      exact: true,
    });
    const submit = lifecycle.getByRole("form", {
      name: "Submit work for review",
      exact: true,
    });
    await submit
      .getByLabel("Submission note", { exact: true })
      .fill("Evidence ready for review.");
    await submit
      .getByRole("button", { name: "Submit for Review", exact: true })
      .click();
    await expect(submit).toHaveCount(0);
    await employee.goto("/my-work");
    await expect(
      employee
        .getByRole("region", { name: "Waiting on Others", exact: true })
        .getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
    await expect(item).toHaveCount(0);
    await page.goto("/my-work");
    let review = page
      .getByRole("region", { name: "Needs My Action", exact: true })
      .getByRole("article")
      .filter({ has: page.getByRole("link", { name: title, exact: true }) });
    await expect(review).toContainText("Review decision required");
    await review
      .getByRole("link", { name: "Review submission", exact: true })
      .click();
    const reviewer = page.getByRole("region", {
      name: "Task lifecycle",
      exact: true,
    });
    await reviewer
      .getByLabel("Required changes", { exact: true })
      .fill("Include the signed results.");
    await reviewer
      .getByRole("button", { name: "Request Changes", exact: true })
      .click();
    await expect(
      reviewer.getByLabel("Required changes", { exact: true }),
    ).toHaveCount(0);
    await employee.goto("/my-work");
    await expect(item).toContainText("Changes Requested");
    await item
      .getByRole("button", { name: "Resume After Changes", exact: true })
      .click();
    await expect(item).toContainText("In Progress");
    await item.getByRole("link", { name: "Open Task", exact: true }).click();
    await submit
      .getByLabel("Submission note", { exact: true })
      .fill("Signed results included.");
    await submit
      .getByRole("button", { name: "Submit for Review", exact: true })
      .click();
    await expect(submit).toHaveCount(0);
    await page.goto("/my-work");
    review = page
      .getByRole("region", { name: "Needs My Action", exact: true })
      .getByRole("article")
      .filter({ has: page.getByRole("link", { name: title, exact: true }) });
    await review
      .getByRole("link", { name: "Review submission", exact: true })
      .click();
    await reviewer
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await expect(reviewer.getByText(/Completed on/)).toBeVisible();
    await employee.goto(url);
    await expect(lifecycle.getByText(/Completed on/)).toBeVisible();
    await employee.goto("/my-work");
    await expect(item).toHaveCount(0);
    await expect(
      plan.getByRole("link", { name: title, exact: true }),
    ).toHaveCount(0);
    const final = await (await employee.request.get("/api/my-work")).json();
    expect(
      final.sections.active.tasks.some((r: { id: string }) => r.id === taskId),
    ).toBe(false);
    expect(
      final.sections.waiting.tasks.some((r: { id: string }) => r.id === taskId),
    ).toBe(false);
    expect(final.counts.needs).toBe(final.sections.needs.total);
    expect(final.time.todayMilliseconds).toBeGreaterThan(1000);
  } finally {
    await employeeContext.close();
  }
});
