import { expect, test, type Page } from "@playwright/test";

async function signInAsAdmin(page: Page) {
  await page.goto("/login");
  await page
    .getByLabel("Account ID (12 digits) or account alias")
    .fill("123456789012");
  await page.getByLabel("IAM user name").fill("admin");
  await page.getByLabel("Password", { exact: true }).fill("Route53Demo!23");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/route53\/v2\/hostedzones/);
}

test.describe("Hosted zones management", () => {
  test("searches, paginates, prevents deleting non-empty zone, and creates/edits/deletes a zone", async ({
    page,
  }) => {
    await signInAsAdmin(page);

    // Verify seeded zones are visible with page size 10
    await page.getByRole("button", { name: "Preferences" }).click();
    const prefsModal = page.getByRole("dialog", { name: "Preferences" });
    await expect(prefsModal).toBeVisible();
    await prefsModal.getByRole("radio", { name: "10 hosted zones" }).check();
    await prefsModal.getByRole("button", { name: "Confirm" }).click();

    await expect(
      page.getByRole("link", { name: "example.com.", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "internal.example.local." }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "big.example.org." }),
    ).toBeVisible();

    // Server-side search by partial name ('big')
    const filterInput = page.getByPlaceholder("Find hosted zones");
    const searchResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/hostedzones") &&
        res.url().includes("q=big") &&
        res.status() === 200,
    );
    await filterInput.fill("big");
    await filterInput.press("Enter");
    await searchResponsePromise;

    await expect(
      page.getByRole("link", { name: "big.example.org." }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "example.com." }),
    ).not.toBeVisible();

    // Clear filter
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(
      page.getByRole("link", { name: "example.com.", exact: true }),
    ).toBeVisible();

    // Attempt to delete non-empty example.com. -> error flashbar & row remains
    const exampleRow = page.getByRole("row", { name: /example\.com\./ });
    await exampleRow.getByRole("radio").check();
    await page.getByRole("button", { name: "Delete" }).click();

    const deleteModal = page.getByRole("dialog", {
      name: "Delete hosted zone",
    });
    await expect(deleteModal).toBeVisible();
    await deleteModal.getByPlaceholder("delete").fill("delete");
    await deleteModal.getByRole("button", { name: "Delete" }).click();

    await expect(
      page.getByText(/non-required resource record sets/i),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "example.com.", exact: true }),
    ).toBeVisible();
    // Dismiss error flashbar so subsequent success flashbar is immediately visible
    await page
      .locator('[aria-label="Notifications"] button')
      .last()
      .click()
      .catch(() => undefined);

    // Create shop.example.com with description and tag env=prod
    await page.getByRole("button", { name: "Create hosted zone" }).click();
    await expect(page).toHaveURL(/\/route53\/v2\/hostedzones\/create$/);

    await page.getByLabel("Domain name").fill("shop.example.com");
    await page.getByLabel("Description").fill("Shop domain");
    await page.getByRole("button", { name: "Add tag" }).click();
    await page.getByLabel("Tag 1 key").fill("env");
    await page.getByLabel("Tag 1 value").fill("prod");
    await page.getByRole("button", { name: "Create hosted zone" }).click();

    await expect(page).toHaveURL(/\/route53\/v2\/hostedzones\/Z[A-Z0-9]+$/);
    await expect(
      page.getByText("Successfully created hosted zone shop.example.com."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Hosted zone details" }).click();
    await expect(page.getByText("Record count")).toBeVisible();
    await expect(
      page
        .getByRole("group", { name: "Hosted zone details" })
        .locator("text=/ns-\\d+\\.awsdns-/"),
    ).toHaveCount(4);

    // Navigate back to Hosted zones list and verify shop.example.com. with Record count 2
    await page
      .locator('nav[aria-label="Breadcrumbs"]')
      .getByRole("link", { name: "Hosted zones" })
      .click();
    await expect(page).toHaveURL(/\/route53\/v2\/hostedzones$/);

    const shopRow = page.getByRole("row", { name: /shop\.example\.com\./ });
    await expect(shopRow).toBeVisible();
    await expect(shopRow).toContainText("2");

    // Edit description
    await shopRow.getByRole("radio").check();
    await page.getByRole("button", { name: "Edit" }).click();
    const editModal = page.getByRole("dialog", { name: "Edit hosted zone" });
    await expect(editModal).toBeVisible();
    await editModal.getByLabel("Description").fill("Updated shop description");
    await editModal.getByRole("button", { name: "Save" }).click();

    await expect(
      page.getByText("Successfully updated hosted zone shop.example.com."),
    ).toBeVisible();
    await expect(shopRow).toContainText("Updated shop description");

    // Delete shop.example.com.
    await shopRow.getByRole("radio").check();
    await page.getByRole("button", { name: "Delete" }).click();
    await expect(deleteModal).toBeVisible();
    await deleteModal.getByPlaceholder("delete").fill("delete");
    await deleteModal.getByRole("button", { name: "Delete" }).click();

    await expect(
      page.getByText("Successfully deleted hosted zone shop.example.com."),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "shop.example.com." }),
    ).not.toBeVisible();
  });
});
