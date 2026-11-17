import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const origin = "http://127.0.0.1:3100";
async function signIn(page: Page, email: string, ip: number) {
  const response = await page.request.post("/api/auth/sign-in/email", {
    headers: { origin, "x-real-ip": `198.51.100.${ip}` },
    data: { email, password: process.env.E2E_PASSWORD },
  });
  expect(response.status()).toBe(200);
  return (await (await page.request.get("/api/auth/get-session")).json()).user;
}
test("blocker stops the timer, transfers action to the resolver and returns work to the employee", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120000);
  const employeeContext = await browser.newContext({
    baseURL: origin,
    viewport: page.viewportSize(),
  });
  const resolverContext = await browser.newContext({
    baseURL: origin,
    viewport: page.viewportSize(),
  });
  const employee = await employeeContext.newPage(),
    resolver = await resolverContext.newPage();
  try {
    await signIn(page, process.env.E2E_MANAGER_EMAIL!, 121);
    const user = await signIn(employee, process.env.E2E_USER_EMAIL!, 122);
    const resolvingUser = await signIn(
      resolver,
      process.env.E2E_OTHER_MANAGER_EMAIL!,
      123,
    );
    const created = await page.request.post("/api/projects", {
      headers: { origin },
      data: {
        name: `Blocked delivery ${testInfo.project.name}`,
        targetDate: "2026-12-31",
      },
    });
    expect(created.status()).toBe(201);
    const { id } = await created.json();
    const version = async () =>
      (await (await page.request.get(`/api/projects/${id}`)).json()).project
        .version;
    for (const person of [user, resolvingUser])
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
    const title = `Waiting for drawing ${testInfo.project.name}`;
    const createdTask = await page.request.post(`/api/projects/${id}/tasks`, {
      headers: { origin },
      data: { title, version: await version() },
    });
    expect(createdTask.status()).toBe(201);
    const { id: taskId } = await createdTask.json();
    const path = `/api/projects/${id}/tasks/${taskId}`,
      url = `/projects/${id}/tasks/${taskId}`;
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
    await employee.goto(url);
    await employee
      .getByRole("button", { name: "Start work", exact: true })
      .click();
    await employee
      .getByRole("button", { name: "Start timer", exact: true })
      .click();
    await expect(
      employee.getByRole("button", { name: "Pause timer", exact: true }),
    ).toBeVisible();
    const blocker = employee.getByRole("region", {
      name: "Task blockers",
      exact: true,
    });
    await blocker.locator("summary", { hasText: "Report blocker" }).click();
    await blocker
      .getByLabel("Blocker reason", { exact: true })
      .fill("Need the approved drawing before continuing.");
    await blocker
      .getByLabel("Resolver", { exact: true })
      .selectOption(resolvingUser.id);
    await blocker
      .getByRole("button", { name: "Report blocker", exact: true })
      .click();
    await expect(
      blocker.getByText("Blocked · Waiting for Information", { exact: true }),
    ).toBeVisible();
    await expect(
      employee.getByRole("button", { name: "Start timer", exact: true }),
    ).toHaveCount(0);
    await expect(
      employee.getByRole("button", { name: "Pause timer", exact: true }),
    ).toHaveCount(0);
    await expect(
      employee.getByRole("button", { name: "Submit for review", exact: true }),
    ).toHaveCount(0);
    const court = employee.getByRole("region", {
      name: "Task assignment",
      exact: true,
    });
    await expect(
      court
        .page()
        .getByRole("region", { name: "Whose court?", exact: true })
        .locator("p")
        .filter({ hasText: "Next action:" }),
    ).toContainText(resolvingUser.name);
    await blocker.scrollIntoViewIfNeeded();
    await employee.screenshot({
      path: testInfo.outputPath("open-blocker.png"),
    });
    const data = await (await employee.request.get(path)).json();
    expect(data.task.assigneeId).toBe(user.id);
    expect(data.time.active).toBeNull();
    expect(data.time.sessions[0].stopReason).toContain("Blocker reported");
    await employee.goto("/my-work");
    await expect(
      employee
        .getByRole("region", { name: "Waiting on others", exact: true })
        .getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
    await resolver.goto("/my-work");
    const waiting = resolver
      .getByRole("region", { name: "Needs my action", exact: true })
      .getByRole("article")
      .filter({
        has: resolver.getByRole("link", { name: title, exact: true }),
      });
    await expect(waiting).toBeVisible();
    expect(
      (await new AxeBuilder({ page: resolver }).analyze()).violations,
    ).toEqual([]);
    await waiting
      .locator("summary")
      .filter({ hasText: "Resolve blocker" })
      .click();
    await waiting
      .getByLabel("Resolution note", { exact: true })
      .fill("Approved drawing supplied and available to the assignee.");
    await waiting
      .getByRole("button", { name: "Resolve blocker", exact: true })
      .click();
    await expect(waiting).toHaveCount(0);
    await employee.goto(url);
    await expect(
      court
        .page()
        .getByRole("region", { name: "Whose court?", exact: true })
        .locator("p")
        .filter({ hasText: "Next action:" }),
    ).toContainText(user.name);
    await expect(
      employee.getByRole("button", { name: "Start timer", exact: true }),
    ).toBeVisible();
    expect(
      (await (await employee.request.get(path)).json()).time.active,
    ).toBeNull();
    await employee
      .getByRole("button", { name: "Start timer", exact: true })
      .click();
    await expect(
      employee.getByRole("button", { name: "Pause timer", exact: true }),
    ).toBeVisible();
    const history = employee.getByRole("region", {
      name: "Task activity",
      exact: true,
    });
    await expect(
      history.getByText("Blocker reported", { exact: true }),
    ).toBeVisible();
    await expect(
      history.getByText("Blocker resolved", { exact: true }),
    ).toBeVisible();
    await expect(
      history.getByText(
        "Approved drawing supplied and available to the assignee.",
        { exact: true },
      ),
    ).toBeVisible();
    await blocker.getByText("Blocker history", { exact: true }).click();
    expect(
      (await new AxeBuilder({ page: employee }).analyze()).violations,
    ).toEqual([]);
    expect(
      await employee.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await employee.screenshot({
      path: testInfo.outputPath("blockers.png"),
      fullPage: true,
    });
    await employee
      .getByRole("button", { name: "Stop timer", exact: true })
      .click();
    await expect(
      employee.getByRole("button", { name: "Start timer", exact: true }),
    ).toBeVisible();
    await page.goto(`/projects/${id}?taskBlocked=yes`);
    await expect(
      page
        .getByRole("region", { name: "Project tasks" })
        .getByRole("link", { name: title, exact: true }),
    ).toHaveCount(0);
  } finally {
    await employeeContext.close();
    await resolverContext.close();
  }
});
