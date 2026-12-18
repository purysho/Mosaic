import { expect, test, type Page } from '@playwright/test';

async function openSample(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: /Explore the sample class/i }).click();
  await expect(page.getByRole('heading', { name: 'Year 7 — Cedar', level: 1 })).toBeVisible();
}

async function generate(page: Page): Promise<void> {
  await page.locator("button[aria-keyshortcuts='Alt+G']").click();
  await expect(page.getByText(/mandatory checks pass/i).first()).toBeVisible({ timeout: 8000 });
  await expect(page.locator('article.group-card')).toHaveCount(6);
}

test('first launch, sample class, grouping, manual adjustment, history, localisation, presentation and persistence', async ({ page }) => {
  const arrangement = page.locator('section[aria-labelledby="arrangement-heading"]');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Every student\. A place to belong\./i })).toBeVisible();
  await expect(page.getByText('Local-first. No account, no cloud.').first()).toBeVisible();
  for (const file of ['Mosaic-Windows-Setup.exe', 'Mosaic-macOS.dmg', 'Mosaic-Linux.AppImage']) {
    await expect(
      page.locator(`a[href="https://github.com/purysho/Mosaic/releases/latest/download/${file}"]`),
    ).toBeVisible();
  }
  await page.screenshot({ path: 'marketing/screenshots/01-first-launch.png', fullPage: false });

  await openSample(page);
  await expect(page.locator('li.student-row')).toHaveCount(24);
  await page.screenshot({ path: 'marketing/screenshots/02-sample-class.png', fullPage: false });

  await generate(page);
  await expect(page.locator('article.group-card')).toHaveCount(6);
  await page.screenshot({ path: 'marketing/screenshots/03-generated-groups.png', fullPage: true });

  // Manual move via the keyboard-accessible select, then undo.
  const elif = page.locator('li.member').filter({ hasText: 'Elif Yilmaz' }).first();
  const groupIndex = async (locator: typeof elif): Promise<number> =>
    locator.evaluate((element) => {
      const grid = element.closest('.group-grid');
      const card = element.closest('.group-card');
      return grid && card ? Array.from(grid.querySelectorAll('.group-card')).indexOf(card) : -1;
    });
  const before = await groupIndex(elif);
  const target = (before + 1) % 6;
  await elif.locator('select').selectOption(String(target));
  await expect(page.locator('.toast')).toBeVisible();
  await expect.poll(async () => groupIndex(page.locator('li.member').filter({ hasText: 'Elif Yilmaz' }).first())).toBe(target);

  await arrangement.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => groupIndex(page.locator('li.member').filter({ hasText: 'Elif Yilmaz' }).first())).toBe(before);

  // Save history, change the arrangement, then restore the saved version.
  await arrangement.getByRole('button', { name: 'Save to history' }).click();
  await expect(page.locator('.history-item')).toHaveCount(1);
  const currentElif = page.locator('li.member').filter({ hasText: 'Elif Yilmaz' }).first();
  await currentElif.locator('select').selectOption(String(target));
  await expect.poll(async () => groupIndex(page.locator('li.member').filter({ hasText: 'Elif Yilmaz' }).first())).toBe(target);
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect.poll(async () => groupIndex(page.locator('li.member').filter({ hasText: 'Elif Yilmaz' }).first())).toBe(before);
  await page.getByRole('button', { name: 'Compare with current' }).click();
  await expect(page.locator('.history-item')).toContainText(/shares \d+ student pairs/i);
  await page.screenshot({ path: 'marketing/screenshots/04-arrangement-and-history.png', fullPage: true });

  // Download CSV export.
  const downloadPromise = page.waitForEvent('download');
  await arrangement.getByRole('button', { name: 'Download CSV' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/groups\.csv$/);

  // Presentation mode: names only, sequential reveal, discreet exit.
  // "Present" also names a roster filter, so target the Arrangement card's button.
  await arrangement.getByRole('button', { name: 'Present', exact: true }).click();
  const presentation = page.getByRole('dialog', { name: 'Presentation mode' });
  await expect(presentation).toBeVisible();
  await page.keyboard.press('Space');
  await expect(presentation.locator('.present-names li').first()).toBeVisible();
  await expect(presentation).not.toContainText('Fictional note');
  await expect(presentation).not.toContainText('Fuller support');
  await page.screenshot({ path: 'marketing/screenshots/05-presentation.png', fullPage: false });
  await page.keyboard.press('Escape');
  await expect(presentation).toBeHidden();

  // Language switch persists across reloads.
  await page.getByRole('button', { name: 'Language' }).click();
  await expect(page.getByRole('heading', { name: '分组方案', level: 2 })).toBeVisible();
  await page.screenshot({ path: 'marketing/screenshots/06-simplified-chinese.png', fullPage: false });
  await page.reload();
  await expect(page.getByRole('heading', { name: '分组方案', level: 2 })).toBeVisible();
  await page.getByRole('button', { name: '语言' }).click();
  await expect(page.getByRole('heading', { name: 'Group plan', level: 2 })).toBeVisible();

  // Reload persistence: class and generated arrangement survive.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Year 7 — Cedar', level: 1 })).toBeVisible();
  await expect(page.locator('article.group-card')).toHaveCount(6);
});

test('create a class, import a pasted list, mark an absence, generate with a shortcut and search', async ({ page }) => {
  const roster = page.locator('section[aria-labelledby="roster-heading"]');
  await page.goto('/');
  await page.getByRole('button', { name: 'New class' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Create a class' })).toBeVisible();
  await page.getByLabel('Class name').fill('10B Physics');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: '10B Physics', level: 1 })).toBeVisible();

  // The empty roster also offers an "Import list" button, so target the card header.
  await roster.locator('.card-head').getByRole('button', { name: 'Import list' }).click();
  await page.getByRole('tab', { name: 'Paste names' }).click();
  await page.getByLabel('One student per line').fill(
    "Amara Okafor\nBen Liu\nChloe Martin\nDarius Ahmed\nElif Yilmaz\nFinn O'Connor",
  );
  await expect(page.getByText('6 students ready to add')).toBeVisible();
  await page.getByRole('button', { name: 'Add to roster' }).click();
  await expect(page.locator('li.student-row')).toHaveCount(6);

  const groupInput = page.getByLabel('Groups', { exact: true });
  await groupInput.fill('2');
  await expect(page.locator('.preview-line')).toHaveText('6 present → 2 groups of 3.');

  // Mark one student absent: the plan now has five present students.
  await page.locator('.presence-toggle').first().click();
  await expect(page.getByText('5 present of 6').first()).toBeVisible();

  // Search and filter the roster.
  await page.getByPlaceholder('Search by name or tag…').fill('Chloe');
  await expect(page.locator('li.student-row')).toHaveCount(1);
  await expect(page.locator('li.student-row')).toContainText('Chloe Martin');
  await page.getByPlaceholder('Search by name or tag…').fill('');
  await roster.getByRole('button', { name: 'Absent', exact: true }).click();
  await expect(page.locator('li.student-row')).toHaveCount(1);
  await roster.getByRole('button', { name: 'All', exact: true }).click();

  // Build groups using the keyboard shortcut. This class has no mandatory rules,
  // so the banner reports the roster/shape check instead of a mandatory-rule count.
  await page.keyboard.press('Alt+g');
  await expect(page.locator('article.group-card')).toHaveCount(2, { timeout: 8000 });
  await expect(page.getByText('Roster and group shape check out').first()).toBeVisible();
  await expect(page.locator('.student-row.absent')).toHaveCount(1);
  await expect(page.locator('li.member').filter({ hasText: 'Amara Okafor' })).toHaveCount(0);
  await expect(page.locator('article.group-card li.member')).toHaveCount(5);

  // Full keyboard-only dialog interaction: focus, open, type, tab to submit and press Enter.
  await roster.locator('.card-head').getByRole('button', { name: 'Add student' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Add a student' })).toBeVisible();
  await page.keyboard.type('Grace Mensah');
  for (let index = 0; index < 7; index += 1) await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Add a student' })).toBeHidden();
  await expect(page.locator('li.student-row')).toHaveCount(7);
});

test('mobile viewport stays usable without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSample(page);
  await generate(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.locator('#arrangement-heading').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'marketing/screenshots/07-mobile.png', fullPage: false });

  await page.locator('.top-actions button[aria-label="Settings & privacy"]').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});
