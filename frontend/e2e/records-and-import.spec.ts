import fs from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, account = "demo-account") {
  await page.goto("/login");
  await page
    .getByLabel("Account ID (12 digits) or account alias")
    .fill(account);
  await page.getByLabel("IAM user name").fill("admin");
  await page.getByLabel("Password", { exact: true }).fill("Route53Demo!23");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/route53\/v2\/hostedzones/);
}

async function selectCloudscapeOption(
  page: Page,
  triggerLabel: string | RegExp,
  optionLabel: string | RegExp,
) {
  await page.getByRole("button", { name: triggerLabel }).click();
  await page.getByRole("option", { name: optionLabel }).first().click();
}

test.describe("Records, tags, wizard, and import/export", () => {
  test("150-record zone pagination, filtering, bulk delete, tags, and DNSSEC tab", async ({
    page,
  }) => {
    await signIn(page);

    // Navigate to big.example.org. detail page
    await page.getByRole("link", { name: "big.example.org." }).click();
    await expect(page).toHaveURL(/\/route53\/v2\/hostedzones\/Z[A-Z0-9]+/);

    // Expand Hosted zone details and verify Record count (150 A + NS + SOA = 152)
    const detailsToggle = page.getByRole("button", {
      name: "Hosted zone details",
    });
    await expect(detailsToggle).toBeVisible();
    await detailsToggle.click();
    await expect(page.getByText("152", { exact: true })).toBeVisible();

    // Filter/search 'record1' and verify API request includes q=record1
    const filterInput = page.getByPlaceholder(/Find records|Filter records/i);
    const searchReq = page.waitForResponse(
      (res) =>
        res.url().includes("/records") &&
        res.url().includes("q=record1") &&
        res.status() === 200,
    );
    await filterInput.fill("record1");
    await filterInput.press("Enter");
    await searchReq;
    await expect(page.getByText(/record1\b/)).toBeVisible();

    // Clear filter
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(page).not.toHaveURL(/tokens=/);

    // Apply PropertyFilter: Record type = A
    await filterInput.click();
    await page.getByRole("option", { name: /Record type/i }).first().click();
    await page.getByRole("option", { name: "Record type = Equals" }).click();
    await page.getByRole("option", { name: /Record type = A$/ }).click();
    await filterInput.press("Enter");
    await expect(page).toHaveURL(/tokens=.*type.*A/);

    // Page through 3 pages
    await expect(page.getByRole("button", { name: "Page 2" })).toBeVisible();
    await page.getByRole("button", { name: "Page 2" }).click();
    await page.getByRole("button", { name: "Page 3" }).click();
    await page.getByRole("button", { name: "Page 1" }).click();

    // Multi-select 3 non-system records (skip apex NS/SOA) and bulk delete
    const recordRows = page.locator("table tbody tr", {
      hasText: /\.big\.example\.org\./,
    });
    await recordRows.nth(0).getByRole("checkbox").check();
    await recordRows.nth(1).getByRole("checkbox").check();
    await recordRows.nth(2).getByRole("checkbox").check();

    await page.getByRole("button", { name: /Delete record/i }).click();
    const deleteDialog = page.getByRole("dialog", { name: /Delete record/i });
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByRole("button", { name: "Delete" }).click();

    await expect(page.getByText("149", { exact: true })).toBeVisible();

    // Switch to Hosted zone tags tab and add tag team=dns
    await page.getByRole("tab", { name: /Hosted zone tags/i }).click();
    await page.getByRole("button", { name: "Manage tags" }).first().click();
    const tagsDialog = page.getByRole("dialog", { name: /Manage tags/i });
    await expect(tagsDialog).toBeVisible();
    await tagsDialog.getByRole("button", { name: "Add tag" }).click();
    await tagsDialog.getByPlaceholder("Key").last().fill("team");
    await tagsDialog.getByPlaceholder("Value").last().fill("dns");
    await tagsDialog.getByRole("button", { name: /Save/i }).click();

    await expect(page.getByRole("rowheader", { name: "team" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "dns" })).toBeVisible();

    // Switch to DNSSEC signing tab -> interactive DNSSEC panel
    await page.getByRole("tab", { name: /DNSSEC signing/i }).click();
    await expect(
      page.getByText(/NOT_SIGNING|Enable DNSSEC signing/i).first(),
    ).toBeVisible();
  });

  test("creates all 9 record types, edits TTL, validates negative errors, runs wizard, and imports/exports", async ({
    page,
  }) => {
    await signIn(page);

    // Create isolated test zone rec-e2e.example.com
    await page.getByRole("button", { name: "Create hosted zone" }).click();
    await page.getByLabel("Domain name").fill("rec-e2e.example.com");
    await page.getByRole("button", { name: "Create hosted zone" }).click();
    await expect(page).toHaveURL(/\/route53\/v2\/hostedzones\/Z[A-Z0-9]+$/);
    const zoneUrl = page.url();

    // Negative validation cases on Quick create: CNAME at apex + invalid IPv4
    await page.getByRole("button", { name: "Create record" }).click();
    await selectCloudscapeOption(page, /Record type/i, /CNAME/);
    await page.getByRole("textbox", { name: "Value" }).fill("target.example.com");
    await page.getByRole("button", { name: "Create records" }).click();
    await expect(
      page.getByText("CNAME records cannot be created at the zone apex.").first(),
    ).toBeVisible();

    await selectCloudscapeOption(page, /Record type/i, /^A\s|A – Routes traffic to an IPv4/i);
    await page.getByLabel("Record name").fill("bad-ip");
    await page.getByRole("textbox", { name: "Value" }).fill("999.999.999.999");
    await page.getByRole("button", { name: "Create records" }).click();
    await expect(page.getByText(/invalid IPv4/i).first()).toBeVisible();

    // Quick create all 9 record types in a batch using "Add another record"
    const recordsToCreate = [
      { name: "www", type: /^A\b/, value: "192.0.2.10" },
      { name: "v6", type: /^AAAA\b/, value: "2001:db8::10" },
      { name: "alias-www", type: /^CNAME\b/, value: "www.rec-e2e.example.com" },
      {
        name: "txt-rec",
        type: /^TXT\b/,
        value: '"v=spf1 include:_spf.example.com ~all"',
      },
      { name: "", type: /^MX\b/, value: "10 mail.rec-e2e.example.com" },
      { name: "sub", type: /^NS\b/, value: "ns1.rec-e2e.example.com" },
      { name: "ptr-rec", type: /^PTR\b/, value: "host.rec-e2e.example.com" },
      {
        name: "_sip._tcp",
        type: /^SRV\b/,
        value: "10 5 5060 sip.rec-e2e.example.com",
      },
      { name: "", type: /^CAA\b/, value: '0 issue "letsencrypt.org"' },
    ];

    // Reload clean quick-create form
    await page.goto(`${zoneUrl}/records/create`);

    for (let i = 0; i < recordsToCreate.length; i++) {
      const rec = recordsToCreate[i];
      if (i > 0) {
        await page.getByRole("button", { name: "Add another record" }).click();
      }
      await page.getByLabel("Record name").nth(i).fill(rec.name);
      await page.getByRole("button", { name: /Record type/i }).nth(i).click();
      await page.getByRole("option", { name: rec.type }).first().click();
      await page.getByRole("textbox", { name: "Value" }).nth(i).fill(rec.value);
    }

    await page.getByRole("button", { name: "Create records" }).click();
    await expect(page).toHaveURL(zoneUrl);

    for (const rec of recordsToCreate) {
      await expect(page.getByText(rec.value).first()).toBeVisible();
    }

    // Edit the A record -> verify Name & Type disabled -> update TTL to 600
    const wwwRow = page.getByRole("row", {
      name: /Select www\.rec-e2e\.example\.com\. \(A\)/,
    });
    await page
      .getByRole("checkbox", { name: "Select www.rec-e2e.example.com. (A)" })
      .check();
    await page.getByRole("button", { name: "Edit record" }).click();

    await expect(page.getByLabel("Record name")).toBeDisabled();
    await expect(page.getByRole("button", { name: /Record type/i })).toBeDisabled();
    await page.getByLabel(/TTL/i).fill("600");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page).toHaveURL(zoneUrl);
    await expect(wwwRow).toContainText("600");

    // Switch to wizard and create a record
    await page.getByRole("button", { name: "Create record" }).click();
    await page.getByRole("button", { name: /Switch to wizard/i }).click();
    await page
      .getByRole("radiogroup", { name: "Routing policy" })
      .getByText("Simple routing")
      .click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Define record" }).first().click();
    const defineDialog = page.getByRole("dialog");
    await defineDialog.getByLabel("Record name").fill("wizard-a");
    await defineDialog.getByRole("textbox", { name: "Value" }).fill("192.0.2.55");
    await defineDialog.getByRole("button", { name: "Define", exact: true }).click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Create records" }).click();
    await expect(page).toHaveURL(zoneUrl);
    await expect(page.getByText("192.0.2.55")).toBeVisible();

    // Import zone file
    await page.getByRole("button", { name: "Import zone file" }).click();
    const importDialog = page.getByRole("dialog", {
      name: /Import zone file/i,
    });
    await expect(importDialog).toBeVisible();
    await importDialog
      .locator("textarea")
      .fill(
        'imported-a 300 IN A 198.51.100.10\nimported-txt 300 IN TXT "hello world"',
      );
    await importDialog.getByRole("button", { name: "Preview" }).click();
    await expect(importDialog.getByText(/to create|2/i)).toBeVisible();
    await importDialog.getByRole("button", { name: "Import" }).click();

    await expect(page.getByText(/Imported/i)).toBeVisible();
    await expect(page.getByText("198.51.100.10")).toBeVisible();

    // Export (BIND) and Export (JSON)
    await page.getByRole("button", { name: "Actions" }).click();
    const bindDownloadPromise = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Export (BIND)" }).click();
    const bindDownload = await bindDownloadPromise;
    const bindPath = await bindDownload.path();
    expect(bindPath).toBeTruthy();
    const bindContent = await fs.readFile(bindPath!, "utf-8");
    expect(bindContent).toContain("rec-e2e.example.com.");

    await page.getByRole("button", { name: "Actions" }).click();
    const jsonDownloadPromise = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Export (JSON)" }).click();
    const jsonDownload = await jsonDownloadPromise;
    const jsonPath = await jsonDownload.path();
    expect(jsonPath).toBeTruthy();
    const jsonContent = await fs.readFile(jsonPath!, "utf-8");
    expect(jsonContent).toContain("rec-e2e.example.com.");

    // Clean up: delete non-system records (check every row except apex NS and SOA), then delete zone
    const rowCheckboxes = page.getByRole("checkbox", { name: /^Select / });
    const rowCount = await rowCheckboxes.count();
    for (let i = 0; i < rowCount; i++) {
      const cb = rowCheckboxes.nth(i);
      const label = (await cb.getAttribute("aria-label")) ?? "";
      if (
        label !== "Select all records" &&
        label !== "Select rec-e2e.example.com. (NS)" &&
        label !== "Select rec-e2e.example.com. (SOA)"
      ) {
        await cb.check();
      }
    }
    const deleteRecBtn = page.getByRole("button", { name: /Delete record/i });
    await expect(deleteRecBtn).toBeEnabled();
    await deleteRecBtn.click();
    await page
      .getByRole("dialog", { name: /Delete record/i })
      .getByRole("button", { name: "Delete" })
      .click();

    await page.getByRole("button", { name: "Delete zone" }).click();
    const deleteZoneDialog = page.getByRole("dialog", {
      name: "Delete hosted zone",
    });
    if (await deleteZoneDialog.isVisible()) {
      await deleteZoneDialog.getByPlaceholder("delete").fill("delete");
      await deleteZoneDialog.getByRole("button", { name: "Delete" }).click();
    }
  });
});
