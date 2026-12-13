import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function expectNoSeriousOrCriticalAxeViolations(
  page: Page,
  contextLabel: string,
) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  const seriousOrCritical = results.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );

  expect(
    seriousOrCritical,
    `Axe serious/critical violations on ${contextLabel}: ${JSON.stringify(
      seriousOrCritical.map((v) => ({
        id: v.id,
        impact: v.impact,
        description: v.description,
        nodes: v.nodes.map((n) => n.target),
      })),
      null,
      2,
    )}`,
  ).toEqual([]);
}

async function setThemeAndReload(page: Page, theme: "light" | "dark") {
  await page.evaluate((nextTheme) => {
    window.localStorage.setItem("r53_theme", nextTheme);
  }, theme);
  await page.reload({ waitUntil: "networkidle" });
}

async function signInAsDemoAdmin(page: Page) {
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.getByLabel(/Account ID/i).fill("123456789012");
  await page.getByLabel(/IAM user name/i).fill("admin");
  await page.getByLabel("Password", { exact: true }).fill("Route53Demo!23");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/route53/v2/hostedzones**");
}

test.describe("Phase 10 Accessibility & Theme Audit", () => {
  test("/login passes axe in light and dark modes", async ({ page }) => {
    await page.goto("/login", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expectNoSeriousOrCriticalAxeViolations(page, "/login (light)");

    await setThemeAndReload(page, "dark");
    await expect(page.locator("body")).toHaveClass(/awsui-dark-mode/);
    await expectNoSeriousOrCriticalAxeViolations(page, "/login (dark)");
  });

  test("console routes pass axe in light, dark, and 768px responsive viewports", async ({
    page,
  }) => {
    await signInAsDemoAdmin(page);

    // Discover a hosted zone ID for detail-page audit
    const zonesRes = await page.request.get("/api/v1/hostedzones");
    expect(zonesRes.ok()).toBeTruthy();
    const zonesData = (await zonesRes.json()) as {
      items?: Array<{ id: string }>;
    };
    const firstZoneId = zonesData.items?.[0]?.id;

    const routesToAudit = [
      "/route53/v2/hostedzones",
      "/route53/v2/hostedzones/create",
      ...(firstZoneId ? [`/route53/v2/hostedzones/${firstZoneId}`] : []),
    ];

    for (const route of routesToAudit) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(route, { waitUntil: "networkidle" });
      await setThemeAndReload(page, "light");
      await expectNoSeriousOrCriticalAxeViolations(page, `${route} (light)`);

      await setThemeAndReload(page, "dark");
      await expect(page.locator("body")).toHaveClass(/awsui-dark-mode/);
      await expectNoSeriousOrCriticalAxeViolations(page, `${route} (dark)`);

      await page.setViewportSize({ width: 768, height: 900 });
      await expectNoSeriousOrCriticalAxeViolations(
        page,
        `${route} (768px dark)`,
      );

      // Reset to light for next route
      await setThemeAndReload(page, "light");
    }
  });
});
