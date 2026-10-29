import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const origin = "http://127.0.0.1:3100";
async function signIn(page: Page, email: string) {
  const response = await page.request.post("/api/auth/sign-in/email", {
    headers: { origin, "x-real-ip": "198.51.100.40" },
    data: { email, password: process.env.E2E_PASSWORD },
  });
  expect(response.status()).toBe(200);
}

test("administrators manage teams, memberships and primary roles with visible history", async ({
  page,
  browser,
}, testInfo) => {
  const teamName = `Coordination ${testInfo.project.name}`;
  const renamed = `${teamName} updated`;
  await signIn(page, process.env.E2E_ADMIN_EMAIL!);
  await page.goto("/settings/teams");
  await page.getByText("Create a team", { exact: true }).click();
  const creation = page.getByRole("form", { name: "Create team", exact: true });
  await creation.getByLabel("Team name", { exact: true }).fill(teamName);
  await creation
    .getByLabel("Description (optional)")
    .fill("Coordination across the department");
  await creation
    .getByRole("button", { name: "Create team", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Team created");
  const article = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: teamName, exact: true }),
  });
  const members = article.getByRole("form", {
    name: `Add member to ${teamName}`,
  });
  await members
    .getByLabel(`Add member to ${teamName}`)
    .selectOption({ label: `Test User (${process.env.E2E_USER_EMAIL})` });
  await members.getByRole("button", { name: "Add member" }).click();
  await expect(
    article.getByRole("list").getByText("Test User", { exact: true }),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("teams.png"),
    fullPage: true,
  });
  const context = await browser.newContext({ baseURL: origin });
  const employee = await context.newPage();
  try {
    await signIn(employee, process.env.E2E_USER_EMAIL!);
    await employee.goto("/settings/profile");
    await expect(employee.getByText("Employee", { exact: true })).toBeVisible();
    await expect(employee.getByText(teamName, { exact: true })).toBeVisible();
    await employee.goto("/team");
    await expect(
      employee.getByRole("heading", { name: teamName, exact: true }),
    ).toBeVisible();
    await expect(
      employee.getByRole("link", { name: "Manage teams", exact: true }),
    ).toHaveCount(0);
    for (const restricted of ["/settings/teams", "/settings/activity"]) {
      await employee.goto(restricted);
      await expect(employee).toHaveURL("/settings");
    }
    await page.goto("/settings/users");
    const roleForm = page.getByRole("form", {
      name: `Update role for ${process.env.E2E_USER_EMAIL}`,
      exact: true,
    });
    await roleForm
      .getByLabel("Operational role", { exact: true })
      .selectOption("manager");
    await roleForm
      .getByRole("button", { name: "Save role", exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText("Role updated");
    await employee.goto("/settings/profile");
    await expect(employee.getByText("Manager", { exact: true })).toBeVisible();
    expect((await employee.request.get("/api/users")).status()).toBe(403);
    await page.getByLabel("Filter by role").selectOption("manager");
    await page.getByLabel("Filter by team").selectOption({ label: teamName });
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(
      page
        .getByRole("region", { name: "User accounts", exact: true })
        .getByRole("article"),
    ).toHaveCount(1);
    await expect(roleForm).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath("roles-memberships.png"),
      fullPage: true,
    });
    await roleForm
      .getByLabel("Operational role", { exact: true })
      .selectOption("employee");
    await roleForm
      .getByRole("button", { name: "Save role", exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText("Role updated");
    await employee.reload();
    await expect(employee.getByText("Employee", { exact: true })).toBeVisible();
    await page.goto("/settings/teams");
    await page.getByText(`Edit ${teamName}`, { exact: true }).click();
    const edit = page.getByRole("form", {
      name: `Edit ${teamName}`,
      exact: true,
    });
    await edit.getByLabel("Team name", { exact: true }).fill(renamed);
    await edit.getByLabel("Team status", { exact: true }).selectOption("false");
    await edit.getByRole("button", { name: "Save team" }).click();
    await expect(
      page.getByRole("heading", { name: renamed, exact: true }),
    ).toBeVisible();
    await employee.goto("/settings/profile");
    await expect(employee.getByText(renamed, { exact: true })).toBeVisible();
    await expect(employee.getByText("Inactive", { exact: true })).toBeVisible();
    await page
      .getByRole("button", {
        name: `Remove Test User from ${renamed}`,
        exact: true,
      })
      .click();
    await expect(page.getByRole("status")).toContainText("Membership removed");
    await employee.reload();
    await expect(
      employee.getByText("You have no team memberships."),
    ).toBeVisible();
    await page.goto("/settings/activity");
    await expect(
      page.getByRole("heading", {
        name: "Administrative activity",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText("Employee → Manager", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: `Deactivated team · ${renamed}`,
        exact: true,
      }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
