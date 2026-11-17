import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const origin = "http://127.0.0.1:3100";
async function signIn(page: Page, email: string, ip: number) {
  const r = await page.request.post("/api/auth/sign-in/email", {
    headers: { origin, "x-real-ip": `198.51.100.${ip}` },
    data: { email, password: process.env.E2E_PASSWORD },
  });
  expect(r.status()).toBe(200);
}
test("accepted work follows progress, revision, resubmission, approval and reopening with accurate ownership", async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, process.env.E2E_MANAGER_EMAIL!, 100);
  const employeeContext = await browser.newContext({
    baseURL: origin,
    viewport: page.viewportSize(),
  });
  const employee = await employeeContext.newPage();
  try {
    await signIn(employee, process.env.E2E_USER_EMAIL!, 101);
    const user = (
      await (await employee.request.get("/api/auth/get-session")).json()
    ).user;
    const made = await page.request.post("/api/projects", {
      headers: { origin },
      data: {
        name: `Lifecycle delivery ${testInfo.project.name}`,
        targetDate: "2026-12-31",
      },
    });
    expect(made.status()).toBe(201);
    const { id } = await made.json();
    const project = await (
      await page.request.get(`/api/projects/${id}`)
    ).json();
    expect(
      (
        await page.request.post(`/api/projects/${id}`, {
          headers: { origin },
          data: {
            action: "add_member",
            version: project.project.version,
            userId: user.id,
          },
        })
      ).status(),
    ).toBe(200);
    const p = await (await page.request.get(`/api/projects/${id}`)).json();
    const title = `Reviewed deliverable ${testInfo.project.name}`;
    const task = await page.request.post(`/api/projects/${id}/tasks`, {
      headers: { origin },
      data: {
        version: p.project.version,
        title,
        priority: "high",
        dueDate: "2026-11-25",
      },
    });
    expect(task.status()).toBe(201);
    const { id: taskId } = await task.json();
    const taskUrl = `/projects/${id}/tasks/${taskId}`;
    await page.goto(taskUrl);
    const manage = page.getByRole("form", {
      name: "Manage assignment",
      exact: true,
    });
    await manage.getByLabel("Assign to", { exact: true }).selectOption(user.id);
    await manage
      .getByRole("button", { name: "Assign task", exact: true })
      .click();
    await expect(
      page
        .getByRole("region", { name: "Task assignment", exact: true })
        .getByText("Pending Acceptance", { exact: true }),
    ).toBeVisible();
    await employee.goto("/my-work");
    const pending = employee
      .getByRole("region", { name: "Needs my action", exact: true })
      .getByRole("article")
      .filter({
        has: employee.getByRole("link", { name: title, exact: true }),
      });
    await pending
      .getByRole("button", { name: "Accept assignment", exact: true })
      .click();
    const ready = employee.getByRole("region", {
      name: "Needs my action",
      exact: true,
    });
    await expect(
      ready.getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
    await ready.getByRole("link", { name: title, exact: true }).click();
    const work = employee.getByRole("region", {
      name: "Task lifecycle",
      exact: true,
    });
    await work.getByRole("button", { name: "Start work", exact: true }).click();
    await expect(
      work.getByRole("form", { name: "Add progress update", exact: true }),
    ).toBeVisible();
    await work
      .getByLabel("Progress note", { exact: true })
      .fill("Gathered and checked the supporting evidence.");
    await work
      .getByRole("button", { name: "Add progress update", exact: true })
      .click();
    await expect(
      employee
        .getByRole("region", { name: "Task activity", exact: true })
        .getByText("Gathered and checked the supporting evidence.", {
          exact: true,
        }),
    ).toBeVisible();
    const submission = work.getByRole("form", {
      name: "Submit work for review",
      exact: true,
    });
    await submission
      .getByLabel("Submission note", { exact: true })
      .fill("First draft ready for review.");
    await submission
      .getByLabel("Deliverable URL (optional)", { exact: true })
      .fill("https://example.invalid/first-draft");
    await submission
      .getByRole("button", { name: "Submit for review", exact: true })
      .click();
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
    ).toContainText("Test Manager");
    await page.goto("/my-work");
    await expect(
      page
        .getByRole("region", { name: "Needs my action", exact: true })
        .getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
    await page.goto(taskUrl);
    const reviewer = page.getByRole("region", {
      name: "Task lifecycle",
      exact: true,
    });
    await reviewer
      .getByLabel("Required changes", { exact: true })
      .fill("Add the missing acceptance evidence.");
    await reviewer
      .getByRole("button", { name: "Request changes", exact: true })
      .click();
    await expect(
      page
        .getByRole("region", { name: "Whose court?", exact: true })
        .locator("p")
        .filter({ hasText: "Next action:" }),
    ).toContainText("Test User");
    await employee.goto("/my-work");
    await expect(
      employee
        .getByRole("region", { name: "Needs my action", exact: true })
        .getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
    await employee.goto(taskUrl);
    await expect(
      employee
        .getByRole("region", { name: "Submission history", exact: true })
        .getByText("Add the missing acceptance evidence.", { exact: true }),
    ).toBeVisible();
    await work
      .getByRole("button", { name: "Resume work", exact: true })
      .click();
    await submission
      .getByLabel("Submission note", { exact: true })
      .fill("Revised deliverable includes acceptance evidence.");
    await submission
      .getByLabel("Deliverable URL (optional)", { exact: true })
      .fill("https://example.invalid/revised");
    await submission
      .getByRole("button", { name: "Submit for review", exact: true })
      .click();
    await expect(
      court
        .page()
        .getByRole("region", { name: "Whose court?", exact: true })
        .locator("p")
        .filter({ hasText: "Next action:" }),
    ).toContainText("Test Manager");
    await page.reload();
    await reviewer
      .getByLabel("Approval note (optional)", { exact: true })
      .fill("Evidence verified and accepted.");
    await reviewer
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    const managerCourt = page.getByRole("region", {
      name: "Task assignment",
      exact: true,
    });
    await expect(
      managerCourt
        .page()
        .getByRole("region", { name: "Whose court?", exact: true })
        .locator("p")
        .filter({ hasText: "Next action:" }),
    ).toContainText("None");
    await expect(reviewer.getByText(/Completed on/)).toBeVisible();
    const history = page.getByRole("region", {
      name: "Submission history",
      exact: true,
    });
    await expect(
      history.getByText("First draft ready for review.", { exact: true }),
    ).toBeVisible();
    await expect(
      history.getByText("Revised deliverable includes acceptance evidence.", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      history.getByText("Evidence verified and accepted.", { exact: true }),
    ).toBeVisible();
    for (const action of [
      "Work started",
      "Progress update",
      "Work submitted for review",
      "Reviewer requested changes.",
      "Work resumed after changes",
      "Task completed",
    ])
      await expect(
        page
          .getByRole("region", { name: "Task activity", exact: true })
          .getByText(action, { exact: true })
          .first(),
      ).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath("completed-lifecycle.png"),
      fullPage: true,
    });
    await employee.goto(taskUrl);
    await expect(
      employee.getByRole("button", { name: "Start work", exact: true }),
    ).toHaveCount(0);
    await expect(
      employee.getByRole("button", { name: "Approve", exact: true }),
    ).toHaveCount(0);
    expect(
      (await new AxeBuilder({ page: employee }).analyze()).violations,
    ).toEqual([]);
    await reviewer
      .getByLabel("Reopening reason", { exact: true })
      .fill("Additional validation requested.");
    await reviewer
      .getByRole("button", { name: "Reopen task", exact: true })
      .click();
    await expect(
      managerCourt
        .page()
        .getByRole("region", { name: "Whose court?", exact: true })
        .locator("p")
        .filter({ hasText: "Next action:" }),
    ).toContainText("Test User");
    await expect(
      history.getByText("Evidence verified and accepted.", { exact: true }),
    ).toBeVisible();
  } finally {
    await employeeContext.close();
  }
});
