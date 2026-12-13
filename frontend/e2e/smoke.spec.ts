import { expect, test } from "@playwright/test";

test("full-stack Route 53 smoke flow", async ({ page }) => {
  const zoneName = `smoke-${Date.now()}.example.com`;

  // 1. Login
  await page.goto("/login");
  await page
    .getByLabel("Account ID (12 digits) or account alias")
    .fill("123456789012");
  await page.getByLabel("IAM user name").fill("admin");
  await page.getByLabel("Password", { exact: true }).fill("Route53Demo!23");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/route53\/v2\/hostedzones/);

  // 2. Create unique hosted zone
  await page.getByRole("button", { name: "Create hosted zone" }).click();
  await page.getByLabel("Domain name").fill(zoneName);
  await page.getByLabel("Description").fill("Smoke test zone");
  await page.getByRole("button", { name: "Create hosted zone" }).click();
  await expect(page).toHaveURL(/\/route53\/v2\/hostedzones\/Z[A-Z0-9]+$/);
  const zoneUrl = page.url();

  // 3. Create A, CNAME, TXT, MX records
  const records = [
    { name: "app", type: /^A\b/, value: "203.0.113.10" },
    { name: "www", type: /^CNAME\b/, value: `app.${zoneName}` },
    { name: "verify", type: /^TXT\b/, value: '"smoke-check=ok"' },
    { name: "", type: /^MX\b/, value: `10 mail.${zoneName}` },
  ];

  await page.getByRole("button", { name: "Create record" }).click();
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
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

  // 4. Search for A record
  const filterInput = page.getByPlaceholder(/Find records|Filter records/i);
  await filterInput.fill("203.0.113.10");
  await filterInput.press("Enter");
  await expect(page).toHaveURL(/203\.0\.113\.10/);
  await expect(
    page.getByRole("table", { name: "Records" }).getByText("203.0.113.10"),
  ).toBeVisible();

  // 5. Edit A record
  await page
    .getByRole("checkbox", { name: `Select app.${zoneName}. (A)` })
    .check();
  await page.getByRole("button", { name: "Edit record" }).click();
  await page.getByRole("textbox", { name: "Value" }).fill("203.0.113.20");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(zoneUrl);
  await expect(page.getByText("203.0.113.20")).toBeVisible();

  // 6. Delete created records
  const clearFiltersBtn = page.getByRole("button", { name: "Clear filters" });
  if (await clearFiltersBtn.isVisible()) {
    await clearFiltersBtn.click();
  }
  const rowCheckboxes = page.getByRole("checkbox", { name: /^Select / });
  const rowCount = await rowCheckboxes.count();
  for (let i = 0; i < rowCount; i++) {
    const cb = rowCheckboxes.nth(i);
    const label = (await cb.getAttribute("aria-label")) ?? "";
    if (
      label !== "Select all records" &&
      label !== `Select ${zoneName}. (NS)` &&
      label !== `Select ${zoneName}. (SOA)`
    ) {
      await cb.check();
    }
  }
  await page.getByRole("button", { name: /Delete record/i }).click();
  await page
    .getByRole("dialog", { name: /Delete record/i })
    .getByRole("button", { name: "Delete" })
    .click();

  // 7. Delete zone
  await page.getByRole("button", { name: "Delete zone" }).click();
  const deleteZoneDialog = page.getByRole("dialog", {
    name: "Delete hosted zone",
  });
  await expect(deleteZoneDialog).toBeVisible();
  await deleteZoneDialog.getByPlaceholder("delete").fill("delete");
  await deleteZoneDialog.getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL(/\/route53\/v2\/hostedzones$/);

  // 8. Logout -> redirected to /login
  await page.getByRole("button", { name: /admin @/i }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
});
