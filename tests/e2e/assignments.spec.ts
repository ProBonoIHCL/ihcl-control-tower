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
test("assignment passes from Manager to A, back on rejection, to B on acceptance, and safely returns on emergency disable", async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, process.env.E2E_MANAGER_EMAIL!, 90);
  const employeeOptions = { baseURL: origin, viewport: page.viewportSize() };
  const aContext = await browser.newContext(employeeOptions),
    bContext = await browser.newContext(employeeOptions);
  const a = await aContext.newPage(),
    b = await bContext.newPage();
  try {
    await signIn(a, process.env.E2E_USER_EMAIL!, 91);
    await signIn(b, process.env.E2E_SECOND_EMPLOYEE_EMAIL!, 92);
    const aUser = (await (await a.request.get("/api/auth/get-session")).json())
        .user,
      bUser = (await (await b.request.get("/api/auth/get-session")).json())
        .user;
    const made = await page.request.post("/api/projects", {
      headers: { origin },
      data: {
        name: `Assignment workflow ${testInfo.project.name}`,
        targetDate: "2026-12-31",
      },
    });
    expect(made.status()).toBe(201);
    const { id } = await made.json();
    for (const user of [aUser, bUser]) {
      const p = await (await page.request.get(`/api/projects/${id}`)).json();
      expect(
        (
          await page.request.post(`/api/projects/${id}`, {
            headers: { origin },
            data: {
              action: "add_member",
              version: p.project.version,
              userId: user.id,
            },
          })
        ).status(),
      ).toBe(200);
    }
    const p = await (await page.request.get(`/api/projects/${id}`)).json();
    const madeTask = await page.request.post(`/api/projects/${id}/tasks`, {
      headers: { origin },
      data: {
        version: p.project.version,
        title: `Assignment handoff ${testInfo.project.name}`,
        priority: "high",
        dueDate: "2026-11-20",
      },
    });
    expect(madeTask.status()).toBe(201);
    const { id: taskId } = await madeTask.json();
    const taskUrl = `/projects/${id}/tasks/${taskId}`,
      title = `Assignment handoff ${testInfo.project.name}`;
    await page.goto(taskUrl);
    const court = page.getByRole("region", {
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
    const form = page.getByRole("form", {
      name: "Manage assignment",
      exact: true,
    });
    await form
      .getByLabel("Assign to", { exact: true })
      .selectOption({ label: "Test User" });
    await form
      .getByRole("button", { name: "Assign task", exact: true })
      .click();
    await expect(
      court.getByText("Pending Acceptance", { exact: true }),
    ).toBeVisible();
    await expect(
      court
        .page()
        .getByRole("region", { name: "Whose court?", exact: true })
        .locator("p")
        .filter({ hasText: "Next action:" }),
    ).toContainText("Test User");
    await a.goto("/my-work");
    const pending = a
      .getByRole("region", { name: "Needs my action", exact: true })
      .getByRole("article")
      .filter({ has: a.getByRole("link", { name: title, exact: true }) });
    await expect(pending).toBeVisible();
    await b.goto("/my-work");
    await expect(b.getByRole("link", { name: title, exact: true })).toHaveCount(
      0,
    );
    await pending.getByText("Reject assignment", { exact: true }).click();
    await pending
      .getByLabel("Rejection reason", { exact: true })
      .fill("An existing deadline prevents accepting this assignment.");
    await pending
      .getByRole("button", { name: "Confirm rejection", exact: true })
      .click();
    await expect(a.getByRole("link", { name: title, exact: true })).toHaveCount(
      0,
    );
    await page.reload();
    await expect(court.getByText("Rejected", { exact: true })).toBeVisible();
    await expect(
      court
        .page()
        .getByRole("region", { name: "Whose court?", exact: true })
        .locator("p")
        .filter({ hasText: "Next action:" }),
    ).toContainText("Test Manager");
    await expect(
      court.locator("dd").filter({ hasText: "Test User" }),
    ).toBeVisible();
    await form
      .getByLabel("Assign to", { exact: true })
      .selectOption({ label: "Second Employee" });
    await form
      .getByRole("button", { name: "Resolve rejection", exact: true })
      .click();
    await expect(
      court
        .page()
        .getByRole("region", { name: "Whose court?", exact: true })
        .locator("p")
        .filter({ hasText: "Next action:" }),
    ).toContainText("Second Employee");
    const current = await (
      await page.request.get(`/api/projects/${id}/tasks/${taskId}`)
    ).json();
    expect(
      (
        await a.request.post(`/api/projects/${id}/tasks/${taskId}/assignment`, {
          headers: { origin },
          data: { action: "accept", version: current.project.version },
        })
      ).status(),
    ).toBe(403);
    await b.goto("/my-work");
    const bPending = b
      .getByRole("region", { name: "Needs my action", exact: true })
      .getByRole("article")
      .filter({ has: b.getByRole("link", { name: title, exact: true }) });
    await expect(bPending).toBeVisible();
    expect((await new AxeBuilder({ page: b }).analyze()).violations).toEqual(
      [],
    );
    await b.screenshot({
      path: testInfo.outputPath("pending-assignments.png"),
      fullPage: true,
    });
    await bPending
      .getByRole("button", { name: "Accept assignment", exact: true })
      .click();
    await expect(
      bPending.getByText("Pending Acceptance", { exact: true }),
    ).toHaveCount(0);
    await expect(
      b
        .getByRole("region", { name: "Needs my action", exact: true })
        .getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(court.getByText("Accepted", { exact: true })).toBeVisible();
    await expect(
      court
        .page()
        .getByRole("region", { name: "Whose court?", exact: true })
        .locator("p")
        .filter({ hasText: "Next action:" }),
    ).toContainText("Second Employee");
    await expect(
      page.getByText("Assignment accepted", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Assignment rejected", { exact: true }),
    ).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath("whose-court.png"),
      fullPage: true,
    });
    await signIn(a, process.env.E2E_ADMIN_EMAIL!, 93);
    expect((await a.goto(taskUrl))?.status()).toBe(404);
    await a.goto("/settings/users");
    const account = a.getByRole("article").filter({
      has: a.getByText(process.env.E2E_SECOND_EMPLOYEE_EMAIL!, {
        exact: true,
      }),
    });
    await account.getByText("Emergency disable", { exact: true }).click();
    const emergency = account.getByRole("form", {
      name: `Emergency disable ${process.env.E2E_SECOND_EMPLOYEE_EMAIL}`,
      exact: true,
    });
    await emergency
      .getByLabel("Reason")
      .fill("Verification of urgent access revocation");
    await emergency
      .getByRole("button", { name: "Emergency disable account", exact: true })
      .click();
    await expect(a.getByRole("status")).toContainText(
      "Account disabled. Open work returned",
    );
    expect(
      (await b.request.get(`/api/projects/${id}/tasks/${taskId}`)).status(),
    ).toBe(401);
    await page.reload();
    await expect(
      court.getByText("Unassigned", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      court
        .page()
        .getByRole("region", { name: "Whose court?", exact: true })
        .locator("p")
        .filter({ hasText: "Next action:" }),
    ).toContainText("Test Manager");
    await expect(
      page.getByText("Assignment returned to manager", { exact: true }),
    ).toBeVisible();
    expect(
      (
        await a.request.post(`/api/users/${bUser.id}`, {
          headers: { origin },
          data: { action: "reactivate" },
        })
      ).status(),
    ).toBe(200);
  } finally {
    await aContext.close();
    await bContext.close();
  }
});
