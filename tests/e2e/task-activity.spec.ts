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
test("manager and employee discuss a task in one chronological feed without changing status, ownership or the running timer", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120000);
  const employeeContext = await browser.newContext({
    baseURL: origin,
    viewport: page.viewportSize(),
    timezoneId: "America/New_York",
  });
  const employee = await employeeContext.newPage();
  try {
    await signIn(page, process.env.E2E_MANAGER_EMAIL!, 131);
    const person = await signIn(employee, process.env.E2E_USER_EMAIL!, 132);
    const made = await page.request.post("/api/projects", {
      headers: { origin },
      data: {
        name: `Task discussion ${testInfo.project.name}`,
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
            userId: person.id,
            version: await version(),
          },
        })
      ).status(),
    ).toBe(200);
    const created = await page.request.post(`/api/projects/${id}/tasks`, {
      headers: { origin },
      data: {
        title: `Discuss evidence ${testInfo.project.name}`,
        version: await version(),
      },
    });
    expect(created.status()).toBe(201);
    const { id: taskId } = await created.json();
    const api = `/api/projects/${id}/tasks/${taskId}`,
      url = `/projects/${id}/tasks/${taskId}`;
    expect(
      (
        await page.request.post(`${api}/assignment`, {
          headers: { origin },
          data: {
            action: "assign",
            assigneeId: person.id,
            version: await version(),
          },
        })
      ).status(),
    ).toBe(200);
    expect(
      (
        await employee.request.post(`${api}/assignment`, {
          headers: { origin },
          data: { action: "accept", version: await version() },
        })
      ).status(),
    ).toBe(200);
    expect(
      (
        await employee.request.post(`${api}/lifecycle`, {
          headers: { origin },
          data: { action: "start", version: await version() },
        })
      ).status(),
    ).toBe(200);
    await employee.goto(url);
    await employee
      .getByRole("button", { name: "Start timer", exact: true })
      .click();
    await expect(
      employee.getByRole("button", { name: "Pause timer", exact: true }),
    ).toBeVisible();
    await expect(
      employee
        .getByRole("region", { name: "Task activity", exact: true })
        .getByText("Work session started", { exact: true }),
    ).toBeVisible();
    const before = await (await page.request.get(api)).json();
    const timerBefore = (await (await employee.request.get(api)).json()).time
      .active;
    await page.goto(url);
    const managerActivity = page.getByRole("region", {
      name: "Task activity",
      exact: true,
    });
    await managerActivity
      .getByLabel("Comment", { exact: true })
      .fill("Please attach the approved evidence before review.");
    await managerActivity
      .getByRole("button", { name: "Post Comment", exact: true })
      .click();
    await expect(
      managerActivity.getByText(
        "Please attach the approved evidence before review.",
        { exact: true },
      ),
    ).toBeVisible();
    await employee.reload();
    const employeeActivity = employee.getByRole("region", {
      name: "Task activity",
      exact: true,
    });
    await expect(
      employeeActivity.getByText(
        "Please attach the approved evidence before review.",
        { exact: true },
      ),
    ).toBeVisible();
    const panel = employee.getByRole("region", {
      name: "Task work timer",
      exact: true,
    });
    const documentHandle = await employee.locator("html").elementHandle(),
      timerHandle = await panel.elementHandle();
    let navigations = 0,
      routeRefreshes = 0;
    const observeNavigation = () => {
      navigations++;
    };
    employee.on("framenavigated", observeNavigation);
    employee.on("request", (request) => {
      if (
        request.headers().rsc === "1" &&
        !request.headers()["next-router-prefetch"]
      )
        routeRefreshes++;
    });
    const reply =
      '<img src=x onerror="window.commentExecuted=true"> Evidence is ready.';
    // Lose the first response after the real server commits, then retry from the same form.
    let loseResponse = true;
    await employee.route(`**${api}/comments`, async (route) => {
      if (loseResponse) {
        loseResponse = false;
        await route.fetch();
        await route.abort("failed");
      } else await route.continue();
    });
    await employeeActivity.getByLabel("Comment", { exact: true }).fill(reply);
    await employeeActivity
      .getByRole("button", { name: "Post Comment", exact: true })
      .click();
    await expect(employeeActivity.getByRole("alert")).toBeVisible();
    await employeeActivity
      .getByRole("button", { name: "Post Comment", exact: true })
      .click();
    await expect(
      employeeActivity.getByText(reply, { exact: true }),
    ).toBeVisible();
    await expect(
      employeeActivity.getByText(reply, { exact: true }),
    ).toHaveCount(1);
    await expect(employeeActivity.locator("img")).toHaveCount(0);
    expect(await employee.evaluate(() => "commentExecuted" in window)).toBe(
      false,
    );
    expect(await documentHandle!.evaluate((n) => n.isConnected)).toBe(true);
    expect(await timerHandle!.evaluate((n) => n.isConnected)).toBe(true);
    expect(navigations).toBe(0);
    expect(routeRefreshes).toBe(0);
    employee.off("framenavigated", observeNavigation);
    await documentHandle?.dispose();
    await timerHandle?.dispose();
    await employeeActivity
      .getByRole("button", { name: "Comments", exact: true })
      .click();
    await expect(employeeActivity.getByRole("listitem")).toHaveCount(2);
    await expect(
      employeeActivity.getByLabel("Comment", { exact: true }),
    ).toHaveValue("");
    await employee.reload();
    await expect(
      employeeActivity.getByText(reply, { exact: true }),
    ).toBeVisible();
    await page.request.post("/api/auth/sign-out", {
      headers: { origin },
      data: {},
    });
    await signIn(page, process.env.E2E_MANAGER_EMAIL!, 133);
    await page.goto(url);
    await expect(
      managerActivity.getByText(reply, { exact: true }),
    ).toBeVisible();
    await expect(
      managerActivity.getByText("Task assigned", { exact: true }),
    ).toBeVisible();
    await expect(
      managerActivity.getByText("Work started", { exact: true }),
    ).toBeVisible();
    const after = await (await page.request.get(api)).json();
    expect(after.task).toEqual(before.task);
    expect(after.project).toEqual(before.project);
    const timerAfter = (await (await employee.request.get(api)).json()).time
      .active;
    expect(timerAfter.id).toBe(timerBefore.id);
    expect(timerAfter.state).toBe("running");
    await expect(
      page
        .getByRole("region", { name: "Task assignment", exact: true })
        .locator("p")
        .filter({ hasText: "Action Required By:" }),
    ).toContainText(person.name);
    const feed = await (
      await page.request.get(`${api}/activity?filter=comments`)
    ).json();
    expect(
      feed.entries.map((e: { comment: { text: string } }) => e.comment.text),
    ).toEqual(["Please attach the approved evidence before review.", reply]);
    expect(
      (
        await page.request.put(`${api}/comments`, {
          headers: { origin },
          data: { text: "Edited" },
        })
      ).status(),
    ).toBe(405);
    expect(
      (
        await page.request.delete(`${api}/comments`, { headers: { origin } })
      ).status(),
    ).toBe(405);
    await managerActivity
      .getByRole("button", { name: "Comments", exact: true })
      .click();
    await expect(managerActivity.getByRole("listitem")).toHaveCount(2);
    await managerActivity.evaluate((element) =>
      element.scrollIntoView({ block: "start" }),
    );
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("task-activity.png") });
    await employee
      .getByRole("button", { name: "Stop timer", exact: true })
      .click();
    await expect(
      employee.getByRole("button", { name: "Start timer", exact: true }),
    ).toBeVisible();
    await expect(
      employeeActivity.getByText("Work session stopped", { exact: true }),
    ).toBeVisible();
  } finally {
    await employeeContext.close();
  }
});
