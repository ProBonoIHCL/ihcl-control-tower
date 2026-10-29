import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const origin = "http://127.0.0.1:3100";
async function signIn(page: Page, email: string, ip: number) {
  const response = await page.request.post("/api/auth/sign-in/email", {
    headers: { origin, "x-real-ip": `198.51.100.${ip}` },
    data: { email, password: process.env.E2E_PASSWORD },
  });
  expect(response.status()).toBe(200);
}
test("project delivery, member access, milestones and management transfer work on desktop and mobile", async ({
  page,
  browser,
}, testInfo) => {
  const title = `Delivery ${testInfo.project.name}`;
  await signIn(page, process.env.E2E_MANAGER_EMAIL!, 60);
  await page.goto("/projects");
  await page.getByText("Create a project", { exact: true }).click();
  const form = page.getByRole("form", { name: "Create project", exact: true });
  await form.getByLabel("Project name", { exact: true }).fill(title);
  await form
    .getByLabel("Description", { exact: true })
    .fill("A real delivery plan with accountable management and checkpoints.");
  await form.getByLabel("Start date (optional)").fill("2026-10-29");
  await form.getByLabel("Target completion date").fill("2026-12-31");
  await form
    .getByRole("button", { name: "Create project", exact: true })
    .click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const projectUrl = page.url();
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  const context = await browser.newContext({ baseURL: origin });
  const employee = await context.newPage();
  const incomingContext = await browser.newContext({ baseURL: origin });
  const incoming = await incomingContext.newPage();
  try {
    await signIn(employee, process.env.E2E_USER_EMAIL!, 61);
    expect((await employee.goto(projectUrl))?.status()).toBe(404);
    const members = page.getByRole("form", {
      name: "Add project member",
      exact: true,
    });
    await members
      .getByLabel("Add project member", { exact: true })
      .selectOption({ label: "Test User" });
    await members
      .getByRole("button", { name: "Add member", exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText(
      "Project member added",
    );
    await employee.goto(projectUrl);
    await expect(
      employee.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    await expect(
      employee.getByText("Edit project details", { exact: true }),
    ).toHaveCount(0);
    await page.getByText("Add a milestone", { exact: true }).click();
    const creation = page.getByRole("form", {
      name: "Create milestone",
      exact: true,
    });
    for (const name of ["Delivery acceptance", "Optional consultation"]) {
      await creation.getByLabel("Milestone name", { exact: true }).fill(name);
      await creation
        .getByLabel("Target date", { exact: true })
        .fill("2026-12-01");
      await creation
        .getByLabel("Acceptance criteria / Definition of Done")
        .fill("- Evidence recorded\n- Outcome agreed");
      if (name.startsWith("Optional"))
        await creation.getByLabel("Required for project completion").uncheck();
      await creation
        .getByRole("button", { name: "Create milestone", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name, exact: true }),
      ).toBeVisible();
    }
    await page
      .getByRole("button", {
        name: "Move Optional consultation up",
        exact: true,
      })
      .click();
    await expect(page.getByRole("status")).toContainText(
      "Milestones reordered",
    );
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
      "Complete all required milestones",
    );
    for (const [name, newStatus] of [
      ["Delivery acceptance", "completed"],
      ["Optional consultation", "cancelled"],
    ]) {
      await page.getByText(`Edit milestone ${name}`, { exact: true }).click();
      const edit = page.getByRole("form", {
        name: `Edit milestone ${name}`,
        exact: true,
      });
      await edit
        .getByLabel("Milestone status", { exact: true })
        .selectOption(newStatus);
      if (newStatus === "cancelled")
        await edit
          .getByLabel("Cancellation reason (required when cancelled)")
          .fill("Consultation no longer needed; delivery criteria unchanged.");
      await edit
        .getByRole("button", { name: "Save milestone", exact: true })
        .click();
      await expect(page.getByRole("status")).toContainText("Milestone updated");
    }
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
      path: testInfo.outputPath("project-details.png"),
      fullPage: true,
    });
    const transfer = page.getByRole("form", {
      name: "Transfer project management",
      exact: true,
    });
    await transfer
      .getByLabel("New project manager")
      .selectOption({ label: "Transfer Manager" });
    await transfer
      .getByRole("button", { name: "Transfer management", exact: true })
      .click();
    await expect(
      page.getByText("Edit project details", { exact: true }),
    ).toHaveCount(0);
    await signIn(incoming, process.env.E2E_OTHER_MANAGER_EMAIL!, 62);
    await incoming.goto(projectUrl);
    await incoming
      .getByRole("button", {
        name: "Remove Test User from project",
        exact: true,
      })
      .click();
    await expect(incoming.getByRole("status")).toContainText(
      "Project member removed",
    );
    expect((await employee.goto(projectUrl))?.status()).toBe(404);
    const close = incoming.getByRole("form", {
      name: "Change project status",
      exact: true,
    });
    await close
      .getByLabel("Project status", { exact: true })
      .selectOption("completed");
    await close
      .getByRole("button", { name: "Update status", exact: true })
      .click();
    await expect(
      incoming.getByText(
        "This project is retained as read-only history. Reopening is not supported.",
      ),
    ).toBeVisible();
    await expect(
      incoming.getByRole("heading", { name: "Project history", exact: true }),
    ).toBeVisible();
    await expect(
      incoming.getByText("Project manager transferred", { exact: true }),
    ).toBeVisible();
    await signIn(employee, process.env.E2E_HEAD_EMAIL!, 63);
    expect((await employee.goto(projectUrl))?.status()).toBe(200);
    await expect(
      employee.getByText("Edit project details", { exact: true }),
    ).toHaveCount(0);
    await signIn(employee, process.env.E2E_ADMIN_EMAIL!, 64);
    expect((await employee.goto(projectUrl))?.status()).toBe(404);
    await page.goto("/projects");
    await page.getByLabel("Search projects").fill(title);
    await page.getByLabel("Filter by status").selectOption("completed");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(
      page.getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
    await page.getByLabel("Filter by status").selectOption("");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page).toHaveURL(/[?&]status=(?:&|$)/);
    await expect(
      page.getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath("project-list.png"),
      fullPage: true,
    });
    expect((await page.goto("/projects?q=one&q=two"))?.status()).toBe(200);
    await expect(
      page.getByRole("heading", { name: "Projects", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
  } finally {
    await context.close();
    await incomingContext.close();
  }
});
