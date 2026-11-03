import {
  test,
  expect,
  type Page,
  type Locator,
  type Request,
} from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const origin = "http://127.0.0.1:3100";
async function signIn(page: Page, email: string, ip: number) {
  const r = await page.request.post("/api/auth/sign-in/email", {
    headers: { origin, "x-real-ip": `198.51.100.${ip}` },
    data: { email, password: process.env.E2E_PASSWORD },
  });
  expect(r.status()).toBe(200);
}
async function expectStableTimerPage(page: Page, panel: Locator) {
  await page.waitForLoadState("networkidle");
  const documentElement = await page.locator("html").elementHandle();
  const element = await panel.elementHandle();
  const before = await panel.getByRole("timer").textContent();
  let documents = 0,
    routeRefreshes = 0,
    reads = 0;
  const observe = (request: Request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame())
      documents++;
    if (
      request.headers().rsc === "1" &&
      !request.headers()["next-router-prefetch"]
    )
      routeRefreshes++;
    if (
      request.method() === "GET" &&
      new URL(request.url()).pathname.endsWith("/work-sessions")
    )
      reads++;
  };
  page.on("request", observe);
  try {
    // These browser events commonly arrive together. They must share one read.
    const refreshed = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname.endsWith("/work-sessions") &&
        r.request().method() === "GET",
    );
    await page.evaluate(() => {
      window.dispatchEvent(new Event("online"));
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect((await refreshed).ok()).toBe(true);
    expect(reads).toBe(1);
    // Observe a complete real polling period, allowing the dev HMR client to run.
    await page.waitForTimeout(32000);
    expect(reads).toBe(2);
    expect(documents).toBe(0);
    expect(routeRefreshes).toBe(0);
    expect(await documentElement!.evaluate((node) => node.isConnected)).toBe(
      true,
    );
    expect(await element!.evaluate((node) => node.isConnected)).toBe(true);
    expect(await panel.getByRole("timer").textContent()).not.toBe(before);
  } finally {
    page.off("request", observe);
    await documentElement?.dispose();
    await element?.dispose();
  }
}
test("task timer survives pause, refresh, disconnect and reauthentication, and submission closes it with retained corrections", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(180000);
  await signIn(page, process.env.E2E_MANAGER_EMAIL!, 110);
  const employeeContext = await browser.newContext({
      baseURL: origin,
      viewport: page.viewportSize(),
      timezoneId: "America/Los_Angeles",
    }),
    employee = await employeeContext.newPage();
  try {
    await signIn(employee, process.env.E2E_USER_EMAIL!, 111);
    const user = (
      await (await employee.request.get("/api/auth/get-session")).json()
    ).user;
    const created = await page.request.post("/api/projects", {
      headers: { origin },
      data: {
        name: `Time records ${testInfo.project.name}`,
        targetDate: "2026-12-31",
      },
    });
    expect(created.status()).toBe(201);
    const { id } = await created.json();
    const version = async () =>
      (await (await page.request.get(`/api/projects/${id}`)).json()).project
        .version;
    expect(
      (
        await page.request.post(`/api/projects/${id}`, {
          headers: { origin },
          data: {
            action: "add_member",
            version: await version(),
            userId: user.id,
          },
        })
      ).status(),
    ).toBe(200);
    const title = `Timed deliverable ${testInfo.project.name}`,
      taskMade = await page.request.post(`/api/projects/${id}/tasks`, {
        headers: { origin },
        data: { version: await version(), title },
      });
    expect(taskMade.status()).toBe(201);
    const { id: taskId } = await taskMade.json();
    const assignment = `/api/projects/${id}/tasks/${taskId}/assignment`,
      lifecycle = `/api/projects/${id}/tasks/${taskId}/lifecycle`,
      timerPath = `/api/projects/${id}/tasks/${taskId}/work-sessions`,
      taskUrl = `/projects/${id}/tasks/${taskId}`;
    expect(
      (
        await page.request.post(assignment, {
          headers: { origin },
          data: {
            action: "assign",
            version: await version(),
            assigneeId: user.id,
          },
        })
      ).status(),
    ).toBe(200);
    expect(
      (
        await employee.request.post(assignment, {
          headers: { origin },
          data: { action: "accept", version: await version() },
        })
      ).status(),
    ).toBe(200);
    expect(
      (
        await employee.request.post(lifecycle, {
          headers: { origin },
          data: { action: "start", version: await version() },
        })
      ).status(),
    ).toBe(200);
    await employee.goto("/my-work");
    const progress = employee
      .getByRole("region", { name: "Needs My Action", exact: true })
      .getByRole("article")
      .filter({
        has: employee.getByRole("link", { name: title, exact: true }),
      });
    await progress
      .getByRole("button", { name: "Start timer", exact: true })
      .click();
    const ownTimer = employee.getByRole("region", {
      name: "My work timer",
      exact: true,
    });
    await expect(ownTimer.getByText(title, { exact: true })).toBeVisible();
    await test.step("page-reloading regression: My Work remains mounted with bounded polling", async () => {
      await expectStableTimerPage(employee, ownTimer);
    });
    await ownTimer
      .getByRole("link", { name: "Open active task", exact: true })
      .click();
    const timer = employee.getByRole("region", {
      name: "Task work timer",
      exact: true,
    });
    await expect(
      timer.getByRole("button", { name: "Pause timer", exact: true }),
    ).toBeVisible();
    await test.step("page-reloading regression: task remains mounted with bounded polling", async () => {
      await expectStableTimerPage(employee, timer);
    });
    await expect
      .poll(async () => timer.getByRole("timer").textContent())
      .not.toBe("00:00:00");
    await timer
      .getByRole("button", { name: "Pause timer", exact: true })
      .click();
    await expect(
      timer.getByRole("button", { name: "Resume timer", exact: true }),
    ).toBeVisible();
    const paused = await timer.getByRole("timer").textContent();
    await employee.reload();
    await expect(timer.getByRole("timer")).toHaveText(paused!);
    await timer
      .getByRole("button", { name: "Resume timer", exact: true })
      .click();
    await expect(
      timer.getByRole("button", { name: "Pause timer", exact: true }),
    ).toBeVisible();
    await employeeContext.setOffline(true);
    await expect
      .poll(async () => timer.getByRole("timer").textContent())
      .not.toBe(paused);
    await employeeContext.setOffline(false);
    const running = await (await employee.request.get(timerPath)).json();
    expect(running.active.state).toBe("running");
    expect(running.active.originalMilliseconds).toBeGreaterThan(1000);
    await timer
      .getByRole("button", { name: "Stop timer", exact: true })
      .click();
    await expect(
      timer.getByText("No Running or Paused timer.", { exact: true }),
    ).toBeVisible();
    const stopped = await (await employee.request.get(timerPath)).json();
    expect(stopped.sessions).toHaveLength(1);
    const first = stopped.sessions[0];
    expect(first.state).toBe("stopped");
    expect(first.originalMilliseconds).toBeGreaterThan(1000);
    await employee.reload();
    const persisted = await (await employee.request.get(timerPath)).json();
    expect(persisted.sessions[0].originalMilliseconds).toBe(
      first.originalMilliseconds,
    );
    await timer.getByText("Correct stopped time", { exact: true }).click();
    const correction = timer.getByRole("form", {
      name: `Correct work session ${first.id}`,
      exact: true,
    });
    await correction
      .getByLabel("Corrected duration (HH:MM:SS)", { exact: true })
      .fill("00:00:00");
    await correction
      .getByLabel("Time correction reason", { exact: true })
      .fill("Forgotten recording period removed after verification.");
    await correction
      .getByRole("button", { name: "Save time correction", exact: true })
      .click();
    await expect(
      timer.getByText("Correction history", { exact: true }),
    ).toBeVisible();
    await timer.getByText("Correction history", { exact: true }).click();
    await expect(
      timer.getByText(
        "Forgotten recording period removed after verification.",
        { exact: true },
      ),
    ).toBeVisible();
    const corrected = await (await employee.request.get(timerPath)).json();
    expect(corrected.sessions[0].originalMilliseconds).toBe(
      first.originalMilliseconds,
    );
    expect(corrected.sessions[0].effectiveMilliseconds).toBe(0);
    await timer
      .getByRole("button", { name: "Start timer", exact: true })
      .click();
    await expect(
      timer.getByRole("button", { name: "Pause timer", exact: true }),
    ).toBeVisible();
    const second = (await (await employee.request.get(timerPath)).json()).active
      .id;
    expect(
      (
        await employee.request.post("/api/auth/sign-out", {
          headers: { origin },
          data: {},
        })
      ).status(),
    ).toBe(200);
    await signIn(employee, process.env.E2E_USER_EMAIL!, 112);
    await employee.goto(taskUrl);
    await expect(
      timer.getByRole("button", { name: "Pause timer", exact: true }),
    ).toBeVisible();
    expect(
      (await (await employee.request.get(timerPath)).json()).active.id,
    ).toBe(second);
    const submission = employee.getByRole("form", {
      name: "Submit work for review",
      exact: true,
    });
    await submission
      .getByLabel("Submission note", { exact: true })
      .fill("Timed work completed for review.");
    await submission
      .getByRole("button", { name: "Submit for Review", exact: true })
      .click();
    await expect(
      timer.getByText("No Running or Paused timer.", { exact: true }),
    ).toBeVisible();
    const final = await (await employee.request.get(timerPath)).json();
    expect(final.sessions).toHaveLength(2);
    expect(
      final.sessions.every((s: { state: string }) => s.state === "stopped"),
    ).toBe(true);
    expect(
      final.sessions.find((s: { id: string }) => s.id === second).stopReason,
    ).toContain("in review");
    expect(
      final.sessions.find((s: { id: string }) => s.id === first.id).corrections,
    ).toHaveLength(1);
    await expect(
      timer.getByRole("button", { name: "Start timer", exact: true }),
    ).toHaveCount(0);
    expect(
      (await new AxeBuilder({ page: employee }).analyze()).violations,
    ).toEqual([]);
    expect(
      await employee.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await employee.screenshot({
      path: testInfo.outputPath("work-sessions.png"),
      fullPage: true,
    });
    await employee.goto("/my-work");
    await expect(
      ownTimer.getByText(/Today.s recorded work time/),
    ).toBeVisible();
    await ownTimer.getByText("My session history", { exact: true }).click();
    await expect(
      ownTimer.getByRole("article").filter({ hasText: title }),
    ).toHaveCount(2);
    await employee.screenshot({
      path: testInfo.outputPath("my-work-time.png"),
      fullPage: true,
    });
    await page.goto(taskUrl);
    await expect(
      page
        .getByRole("region", { name: "Task work timer", exact: true })
        .getByRole("article"),
    ).toHaveCount(2);
  } finally {
    await employeeContext.close();
  }
});
