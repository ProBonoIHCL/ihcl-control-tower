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
test("Manager plans tasks and subtasks while closure and member permissions stay enforced", async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, process.env.E2E_MANAGER_EMAIL!, 80);
  const created = await page.request.post("/api/projects", {
    headers: { origin },
    data: {
      name: `Task planning ${testInfo.project.name}`,
      targetDate: "2026-12-31",
    },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  const projectUrl = `/projects/${id}`,
    title = `Prepare briefing ${testInfo.project.name}`;
  const context = await browser.newContext({ baseURL: origin });
  const employee = await context.newPage();
  try {
    await signIn(employee, process.env.E2E_USER_EMAIL!, 81);
    const session = await (
      await employee.request.get("/api/auth/get-session")
    ).json();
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
            userId: session.user.id,
          },
        })
      ).status(),
    ).toBe(200);
    await page.goto(projectUrl);
    await page.getByText("Add a milestone", { exact: true }).click();
    const milestone = page.getByRole("form", {
      name: "Create milestone",
      exact: true,
    });
    await milestone
      .getByLabel("Milestone name", { exact: true })
      .fill("Briefing approved");
    await milestone
      .getByLabel("Target date", { exact: true })
      .fill("2026-12-01");
    await milestone
      .getByRole("button", { name: "Create milestone", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Briefing approved", exact: true }),
    ).toBeVisible();
    await page.getByText("Create a task", { exact: true }).click();
    const creation = page.getByRole("form", {
      name: "Create task",
      exact: true,
    });
    await creation.getByLabel("Task title", { exact: true }).fill(title);
    await creation
      .getByLabel("Description (optional)")
      .fill(
        "Prepare the departmental briefing and retain the supporting evidence.",
      );
    await creation.getByLabel("Priority", { exact: true }).selectOption("high");
    await creation.getByLabel("Due date (optional)").fill("2026-11-15");
    await creation
      .getByLabel("Estimated effort in hours (optional)")
      .fill("2.75");
    await creation
      .getByLabel("Milestone (optional)")
      .selectOption({ label: "Briefing approved" });
    await creation
      .getByRole("button", { name: "Create task", exact: true })
      .click();
    await expect(page).toHaveURL(/\/projects\/[^/]+\/tasks\/[^/]+$/);
    const taskUrl = page.url();
    await expect(
      page.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    await page.getByText("Add a subtask", { exact: true }).click();
    const child = page.getByRole("form", {
      name: "Create subtask",
      exact: true,
    });
    await child
      .getByLabel("Task title", { exact: true })
      .fill("Collect evidence");
    await child
      .getByRole("button", { name: "Create subtask", exact: true })
      .click();
    const childLink = page.getByRole("link", {
      name: "Collect evidence",
      exact: true,
    });
    await expect(childLink).toBeVisible();
    const childUrl = await childLink.getAttribute("href");
    await page.getByText("Edit task details", { exact: true }).click();
    const edit = page.getByRole("form", { name: "Edit task", exact: true });
    await edit.getByLabel("Priority", { exact: true }).selectOption("critical");
    await edit.getByLabel("Due date (optional)").fill("2026-11-20");
    await edit.getByLabel("Estimated effort in hours (optional)").fill("3.5");
    await edit.getByRole("button", { name: "Save task", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Task updated");
    await expect(
      page.getByText("Critical", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText("20 Nov 2026", { exact: true }).first(),
    ).toBeVisible();
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze()
      ).violations,
    ).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath("task-detail.png"),
      fullPage: true,
    });
    await employee.goto(taskUrl);
    await expect(
      employee.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    await expect(
      employee.getByText("Edit task details", { exact: true }),
    ).toHaveCount(0);
    await expect(
      employee.getByText("Cancel this task", { exact: true }),
    ).toHaveCount(0);
    await signIn(employee, process.env.E2E_OTHER_MANAGER_EMAIL!, 82);
    expect((await employee.goto(taskUrl))?.status()).toBe(404);
    await page.goto(projectUrl);
    const filters = page.getByRole("form", {
      name: "Filter project tasks",
      exact: true,
    });
    await filters.getByLabel("Search tasks", { exact: true }).fill(title);
    await filters.getByLabel("Task priority filter").selectOption("critical");
    await filters.getByLabel("Task status filter").selectOption("open");
    await filters
      .getByLabel("Task milestone filter")
      .selectOption({ label: "Briefing approved" });
    await filters.getByLabel("Sort tasks").selectOption("priority");
    await filters
      .getByRole("button", { name: "Apply task filters", exact: true })
      .click();
    const taskSection = page.getByRole("region", {
      name: "Project tasks",
      exact: true,
    });
    await expect(
      taskSection.getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
    await expect(
      taskSection.getByRole("link", { name: "Collect evidence", exact: true }),
    ).toHaveCount(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath("project-tasks.png"),
      fullPage: true,
    });
    const status = page.getByRole("form", {
      name: "Change project status",
      exact: true,
    });
    await status
      .getByLabel("Project status", { exact: true })
      .selectOption("completed");
    await status
      .getByRole("button", { name: "Update status", exact: true })
      .click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "Open tasks or other unfinished work prevent project closure",
    );
    await page
      .getByText("Edit milestone Briefing approved", { exact: true })
      .click();
    const finish = page.getByRole("form", {
      name: "Edit milestone Briefing approved",
      exact: true,
    });
    await finish
      .getByLabel("Milestone status", { exact: true })
      .selectOption("completed");
    await finish
      .getByRole("button", { name: "Save milestone", exact: true })
      .click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "Open tasks or other unfinished work prevent milestone closure",
    );
    await page.goto(taskUrl);
    await page.getByText("Cancel this task", { exact: true }).click();
    let cancel = page.getByRole("form", { name: "Cancel task", exact: true });
    await cancel
      .getByLabel("Cancellation reason", { exact: true })
      .fill("Scope withdrawn");
    await cancel
      .getByRole("button", { name: "Cancel task", exact: true })
      .click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "Cancel open subtasks explicitly",
    );
    await page.goto(childUrl!);
    await page.getByText("Cancel this task", { exact: true }).click();
    cancel = page.getByRole("form", { name: "Cancel task", exact: true });
    await cancel
      .getByLabel("Cancellation reason", { exact: true })
      .fill("Evidence request withdrawn");
    await cancel
      .getByRole("button", { name: "Cancel task", exact: true })
      .click();
    await expect(
      page.getByText(
        "Cancelled tasks are read-only. Reason: Evidence request withdrawn",
      ),
    ).toBeVisible();
    await page.goto(taskUrl);
    await page.getByText("Cancel this task", { exact: true }).click();
    cancel = page.getByRole("form", { name: "Cancel task", exact: true });
    await cancel
      .getByLabel("Cancellation reason", { exact: true })
      .fill("Scope withdrawn");
    await cancel
      .getByRole("button", { name: "Cancel task", exact: true })
      .click();
    await expect(
      page.getByText("Cancelled tasks are read-only. Reason: Scope withdrawn"),
    ).toBeVisible();
    await expect(
      page.getByText("Edit task details", { exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Task history", exact: true }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
