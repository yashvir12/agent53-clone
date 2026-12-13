import { expect, test, type Page } from "@playwright/test";

const COMING_SOON_ROUTES = [
  { href: "/route53/v2/dashboard", label: "Dashboard" },
  { href: "/route53/v2/health-checks", label: "Health checks" },
  { href: "/route53/v2/profiles", label: "Profiles" },
  { href: "/route53/v2/cidr-collections", label: "CIDR collections" },
  { href: "/route53/v2/traffic-policies", label: "Traffic policies" },
  { href: "/route53/v2/policy-records", label: "Policy records" },
  { href: "/route53/v2/domains/registered", label: "Registered domains" },
  { href: "/route53/v2/domains/requests", label: "Requests" },
  { href: "/route53/v2/resolver/vpcs", label: "VPCs" },
  { href: "/route53/v2/resolver/inbound-endpoints", label: "Inbound endpoints" },
  {
    href: "/route53/v2/resolver/outbound-endpoints",
    label: "Outbound endpoints",
  },
  { href: "/route53/v2/resolver/rules", label: "Rules" },
  { href: "/route53/v2/resolver/query-logging", label: "Query logging" },
  { href: "/route53/v2/dns-firewall/rule-groups", label: "Rule groups" },
  { href: "/route53/v2/dns-firewall/domain-lists", label: "Domain lists" },
];

async function signIn(page: Page) {
  await page.goto("/login");
  await page
    .getByLabel("Account ID (12 digits) or account alias")
    .fill("123456789012");
  await page.getByLabel("IAM user name").fill("admin");
  await page.getByLabel("Password", { exact: true }).fill("Route53Demo!23");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/route53\/v2\/hostedzones/);
}

test.describe("Auth and console shell", () => {
  test("redirects unauthenticated users, rejects wrong password, persists session, and signs out", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (!text.includes("401 (Unauthorized)")) {
          errors.push(text);
        }
      }
    });

    await page.goto("/route53/v2/hostedzones");
    await expect(page).toHaveURL(/\/login\?next=%2Froute53%2Fv2%2Fhostedzones/);

    await page
      .getByLabel("Account ID (12 digits) or account alias")
      .fill("demo-account");
    await page.getByLabel("IAM user name").fill("admin");
    await page.getByLabel("Password", { exact: true }).fill("WrongPassword!");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(
      page.getByText(
        "Your authentication information is incorrect. Please try again.",
      ),
    ).toBeVisible();

    await page.getByLabel("Password", { exact: true }).fill("Route53Demo!23");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/route53\/v2\/hostedzones/);

    await page.reload();
    await expect(page).toHaveURL(/\/route53\/v2\/hostedzones/);
    await expect(
      page.getByRole("heading", { name: /Hosted zones/i }),
    ).toBeVisible();

    await page.getByRole("button", { name: /admin @/i }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.goto("/route53/v2/hostedzones");
    await expect(page).toHaveURL(/\/login/);
    expect(errors).toEqual([]);
  });

  test("allows creating a new AWS account with isolated hosted zones", async ({
    page,
  }) => {
    await page.goto("/login");
    await page
      .getByRole("button", { name: "Create a new AWS account" })
      .click();
    await page.getByLabel("Account alias").fill(`team-${Date.now()}`);
    await page.getByLabel("IAM user name").fill("alice");
    await page.getByLabel("Password", { exact: true }).fill("AlicePass!23");
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(/\/route53\/v2\/hostedzones/);
    await expect(page.getByRole("button", { name: /alice @/i })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Hosted zones/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "example.com.", exact: true }),
    ).not.toBeVisible();
  });

  test("persists dark mode & compact density and supports keyboard shortcuts", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await signIn(page);

    // Open Display settings from top nav account menu
    await page.getByRole("button", { name: /admin @/i }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();

    const settingsModal = page.getByRole("dialog", {
      name: "Display settings",
    });
    await expect(settingsModal).toBeVisible();
    await settingsModal.getByRole("radio", { name: "Dark" }).check();
    await settingsModal.getByRole("radio", { name: "Compact" }).check();
    await settingsModal.getByRole("button", { name: "Done" }).click();

    await expect(page.locator("body")).toHaveClass(/awsui-dark-mode/);
    await expect(page.locator("body")).toHaveClass(/awsui-compact-mode/);

    await page.reload();
    await expect(page.locator("body")).toHaveClass(/awsui-dark-mode/);
    await expect(page.locator("body")).toHaveClass(/awsui-compact-mode/);

    // Reset to light & comfortable so subsequent tests have default appearance
    await page.getByRole("button", { name: /admin @/i }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    await settingsModal.getByRole("radio", { name: "Light" }).check();
    await settingsModal.getByRole("radio", { name: "Comfortable" }).check();
    await settingsModal.getByRole("button", { name: "Done" }).click();

    // Keyboard shortcuts: '?' opens shortcuts modal
    await page.locator("body").click();
    await page.keyboard.press("Shift+?");
    const shortcutsDialog = page.getByRole("dialog", {
      name: /Keyboard shortcuts/i,
    });
    await expect(shortcutsDialog).toBeVisible();
    await shortcutsDialog.getByRole("button", { name: /Close/i }).click();

    // '/' focuses filter input
    await page.keyboard.press("/");
    const filterInput = page.getByPlaceholder("Find hosted zones");
    await expect(filterInput).toBeFocused();
    await filterInput.blur();

    // Navigate away then 'g' -> 'h' returns to Hosted zones
    await page.goto("/route53/v2/dashboard");
    await expect(page).toHaveURL(/\/route53\/v2\/dashboard/);
    await page.locator("body").click();
    await page.keyboard.press("g");
    await page.keyboard.press("h");
    await expect(page).toHaveURL(/\/route53\/v2\/hostedzones/);

    expect(errors).toEqual([]);
  });

  test("renders every Coming Soon side-nav route with active highlight and breadcrumbs", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (!text.includes("401 (Unauthorized)")) {
          errors.push(text);
        }
      }
    });

    await signIn(page);

    for (const route of COMING_SOON_ROUTES) {
      await page.goto(route.href);
      await expect(page).toHaveURL(new RegExp(`${route.href}$`));
      await expect(
        page.locator(`nav[aria-label="Breadcrumbs"]`),
      ).toContainText(route.label);
      const navLink = page
        .locator(`nav[aria-label="Side navigation"] a[href="${route.href}"]`)
        .first();
      await expect(navLink).toBeVisible();
    }

    expect(errors).toEqual([]);
  });
});
