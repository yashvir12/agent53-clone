import { expect, test, type Page } from "@playwright/test";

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

test.describe("Route 53 full feature pages (seeded DB + CRUD)", () => {
  test("renders seeded data on all 16 pages with zero console errors", async ({
    page,
  }) => {
    await signIn(page);

    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    // 1. Dashboard
    await page.goto("/route53/v2/dashboard");
    await expect(
      page.getByRole("heading", { name: /Route 53 Dashboard/i }),
    ).toBeVisible();
    await expect(page.getByText("api-prod-https")).toBeVisible();

    // 2. Health checks
    await page.goto("/route53/v2/health-checks");
    await expect(page.getByText("api-prod-https")).toBeVisible();
    await expect(page.getByText("legacy-worker-http")).toBeVisible();

    // 3. Profiles
    await page.goto("/route53/v2/profiles");
    await expect(page.getByText("corp-baseline-profile")).toBeVisible();

    // 4. CIDR collections
    await page.goto("/route53/v2/cidr-collections");
    await expect(page.getByText("office-and-cdn-cidrs")).toBeVisible();

    // 5. Traffic policies
    await page.goto("/route53/v2/traffic-policies");
    await expect(page.getByText("geo-weighted-api")).toBeVisible();

    // 6. Policy records
    await page.goto("/route53/v2/policy-records");
    await expect(page.getByText("api.example.com.")).toBeVisible();

    // 7. Registered domains & Requests
    await page.goto("/route53/v2/domains/registered");
    await expect(page.getByText("example.com.")).toBeVisible();
    await page.goto("/route53/v2/domains/requests");
    await expect(page.getByText("REGISTER_DOMAIN").first()).toBeVisible();

    // 8. Resolver VPCs, Inbound/Outbound endpoints, Rules, Query logging
    await page.goto("/route53/v2/resolver/vpcs");
    await expect(page.getByText("vpc-0a1b2c3d4e5f00001")).toBeVisible();
    await page.goto("/route53/v2/resolver/inbound-endpoints");
    await expect(page.getByText("corp-inbound-us-east-1")).toBeVisible();
    await page.goto("/route53/v2/resolver/outbound-endpoints");
    await expect(page.getByText("corp-outbound-us-east-1")).toBeVisible();
    await page.goto("/route53/v2/resolver/rules");
    await expect(page.getByText("onprem.corp.local.")).toBeVisible();
    await page.goto("/route53/v2/resolver/query-logging");
    await expect(page.getByText("prod-vpc-dns-logs")).toBeVisible();

    // 9. DNS Firewall Rule groups & Domain lists
    await page.goto("/route53/v2/dns-firewall/rule-groups");
    await expect(page.getByText("prod-egress-baseline")).toBeVisible();
    await page.goto("/route53/v2/dns-firewall/domain-lists");
    await expect(page.getByText("blocked-social-and-ads")).toBeVisible();

    // 10. Zone DNSSEC tab on example.com. (seeded as SIGNING)
    await page.goto("/route53/v2/hostedzones/Z0123456789EXA?tab=dnssec");
    await expect(page.getByText("SIGNING", { exact: true })).toBeVisible();
    await expect(page.getByText(/3600 IN DS 12345 13 2/)).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("performs end-to-end CRUD across Health checks, Profiles, Domains, Resolver, Firewall, and DNSSEC", async ({
    page,
  }) => {
    await signIn(page);

    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    // 1. Health checks: create -> toggle status -> delete
    await page.goto("/route53/v2/health-checks");
    await page.getByRole("button", { name: "Create health check" }).click();
    const hcModal = page.getByRole("dialog", { name: "Create health check" });
    await hcModal.getByLabel("Name", { exact: true }).fill("e2e-hc-check");
    await hcModal.getByLabel(/Domain name/i).fill("health.example.com");
    await hcModal.getByRole("button", { name: "Create" }).click();
    await expect(page.getByText("e2e-hc-check")).toBeVisible();

    await page.getByRole("radio", { name: /Select e2e-hc-check/ }).check();
    await page.getByRole("button", { name: /Toggle status/i }).click();
    const hcRow = page.getByRole("row", { name: /e2e-hc-check/ });
    await expect(hcRow).toContainText("Unhealthy");
    await page.getByRole("button", { name: "Delete" }).click();
    await page
      .getByRole("dialog", { name: /Delete health check/i })
      .getByRole("button", { name: "Delete" })
      .click();
    await expect(
      page.getByRole("table").getByText("e2e-hc-check"),
    ).not.toBeVisible();

    // 2. Profiles: create -> delete
    await page.goto("/route53/v2/profiles");
    await page.getByRole("button", { name: "Create profile" }).click();
    const profModal = page.getByRole("dialog", { name: "Create profile" });
    await profModal.getByLabel("Profile name").fill("e2e-profile");
    await profModal.getByRole("button", { name: "Create profile" }).click();
    await expect(page.getByText("e2e-profile")).toBeVisible();
    await page.getByRole("radio", { name: /Select e2e-profile/ }).check();
    await page.getByRole("button", { name: "Delete" }).click();
    await page
      .getByRole("dialog", { name: /Delete profile/i })
      .getByRole("button", { name: "Delete" })
      .click();
    await expect(
      page.getByRole("table").getByText("e2e-profile"),
    ).not.toBeVisible();

    // 3. Registered domains: register domain -> verify in Domain requests
    const newDom = `e2e-reg-${Date.now()}.com`;
    await page.goto("/route53/v2/domains/registered");
    await page.getByRole("button", { name: "Register domain" }).click();
    const regModal = page.getByRole("dialog", { name: "Register domain" });
    await regModal.getByLabel("Domain name").fill(newDom);
    await regModal.getByRole("button", { name: "Register domain" }).click();
    await expect(page.getByText(`${newDom}.`)).toBeVisible();
    await page.goto("/route53/v2/domains/requests");
    await expect(page.getByText(`${newDom}.`)).toBeVisible();

    // 4. Resolver rules: create -> delete
    await page.goto("/route53/v2/resolver/rules");
    await page.getByRole("button", { name: "Create rule" }).click();
    const ruleModal = page.getByRole("dialog", { name: "Create resolver rule" });
    await ruleModal.getByLabel("Name", { exact: true }).fill("e2e-forward-rule");
    await ruleModal.getByLabel(/Domain name/i).fill("e2e.corp.local.");
    await ruleModal.getByRole("button", { name: "Create rule" }).click();
    await expect(
      page.getByRole("table").getByText("e2e-forward-rule"),
    ).toBeVisible();
    await page.getByRole("radio", { name: /Select e2e-forward-rule/ }).check();
    await page.getByRole("button", { name: "Delete" }).click();
    await page
      .getByRole("dialog", { name: /Delete resolver rule/i })
      .getByRole("button", { name: "Delete" })
      .click();
    await expect(
      page.getByRole("table").getByText("e2e-forward-rule"),
    ).not.toBeVisible();

    // 5. Resolver query logging: create -> delete
    await page.goto("/route53/v2/resolver/query-logging");
    await page.getByRole("button", { name: "Configure query logging" }).click();
    const qlogModal = page.getByRole("dialog", {
      name: "Configure query logging",
    });
    await qlogModal.getByLabel("Name", { exact: true }).fill("e2e-qlog");
    await qlogModal.getByRole("button", { name: "Create" }).click();
    await expect(page.getByRole("table").getByText("e2e-qlog")).toBeVisible();
    await page.getByRole("radio", { name: /Select e2e-qlog/ }).check();
    await page.getByRole("button", { name: "Delete" }).click();
    await page
      .getByRole("dialog", { name: /Delete query logging configuration/i })
      .getByRole("button", { name: "Delete" })
      .click();
    await expect(
      page.getByRole("table").getByText("e2e-qlog"),
    ).not.toBeVisible();

    // 6. DNS Firewall domain list: create -> delete
    await page.goto("/route53/v2/dns-firewall/domain-lists");
    await page.getByRole("button", { name: "Add domain list" }).click();
    const fdlModal = page.getByRole("dialog", { name: "Add domain list" });
    await fdlModal.getByLabel("Domain list name").fill("e2e-blocklist");
    await fdlModal.getByLabel(/Domains/i).fill("bad.e2e.example");
    await fdlModal.getByRole("button", { name: "Add domain list" }).click();
    await expect(page.getByText("e2e-blocklist")).toBeVisible();
    await page.getByRole("radio", { name: /Select e2e-blocklist/ }).check();
    await page.getByRole("button", { name: "Delete" }).click();
    await page
      .getByRole("dialog", { name: /Delete domain list/i })
      .getByRole("button", { name: "Delete" })
      .click();
    await expect(
      page.getByRole("table").getByText("e2e-blocklist"),
    ).not.toBeVisible();

    // 7. Zone DNSSEC toggle on big.example.org. (NOT_SIGNING -> SIGNING -> NOT_SIGNING)
    await page.goto("/route53/v2/hostedzones/Z0123456789BIG?tab=dnssec");
    await expect(page.getByText("NOT_SIGNING")).toBeVisible();
    await page
      .getByRole("button", { name: "Enable DNSSEC signing" })
      .click();
    await expect(page.getByText("SIGNING", { exact: true })).toBeVisible();
    await page
      .getByRole("button", { name: "Disable DNSSEC signing" })
      .click();
    await page
      .getByRole("dialog", { name: "Disable DNSSEC signing" })
      .getByRole("button", { name: "Disable DNSSEC signing" })
      .click();
    await expect(page.getByText("NOT_SIGNING")).toBeVisible();

    expect(errors).toEqual([]);
  });
});
