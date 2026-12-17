import { expect, test, type Page } from '@playwright/test';

async function openDemo(page: Page) {
  await page.goto('/?demo');
  await expect(page.locator('#map[data-ready="true"]')).toBeVisible();
  await expect(page.locator('.hole-item')).toHaveCount(9);
}

test.beforeEach(async ({ page }) => {
  // Keep runs independent and fast: plan basemap (no imagery), imperial units.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('tz-e2e')) {
      localStorage.clear();
      localStorage.setItem(
        'throwzone:prefs',
        JSON.stringify({ basemap: 'plan', units: 'imperial' }),
      );
      sessionStorage.setItem('tz-e2e', '1');
    }
  });
});

test('starts with a welcome card and shows the build', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Lay out a course' })).toBeVisible();
  await expect(page.getByTestId('build-label')).toHaveText(/^v\d+\.\d+\.\d+ · build \S+ · \S+$/);
  await expect(page.getByRole('button', { name: 'Safety report' })).toBeDisabled();
});

test('loads the demo and reports conflicts', async ({ page }) => {
  await openDemo(page);
  const status = page.getByTestId('course-status');
  await expect(status).toContainText('Changes required');
  await expect(page.locator('.tabs [aria-selected="true"]')).toContainText('Holes');

  await page.locator('.hole-item').first().click();
  const detail = page.getByTestId('hole-detail');
  await expect(detail).toContainText('Hole 1');
  await expect(detail.locator('input[data-change="hole-name"]')).toHaveValue('Picnic Grove');
  await expect(detail.locator('.conflict').first()).toContainText('Playground');

  await detail.locator('.conflict-main').first().click();
  await expect(detail.locator('.conflict.is-focused .conflict-more')).toContainText('cone');
});

test('draws a hole on the map and undoes it', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#map[data-ready="true"]')).toBeVisible();
  await page.getByRole('button', { name: 'Draw first hole' }).click();
  await expect(page.locator('.mode-banner')).toContainText('Hole 1');

  // Zoom in so a short drag of the mouse is a plausible hole length.
  await page.evaluate(() => {
    const { app } = (
      window as unknown as { throwzone: { app: { map: { map: { jumpTo(o: object): void } } } } }
    ).throwzone;
    app.map.map.jumpTo({ center: [-92.1, 46.81], zoom: 17 });
  });
  const box = (await page.locator('#map').boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.6);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.4);
  await expect(page.locator('.hole-item')).toHaveCount(1);
  await expect(page.getByTestId('hole-detail')).toContainText('Hole 1');

  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await expect(page.locator('.hole-item')).toHaveCount(0);
  await page.keyboard.press('Control+Shift+z');
  await expect(page.locator('.hole-item')).toHaveCount(1);
});

test('switching the profile and units updates the analysis', async ({ page }) => {
  await openDemo(page);
  const critical = page.getByTestId('course-status').locator('.status-counts b').first();
  const before = Number(await critical.textContent());
  await page.locator('#profile-select').selectOption('tournament');
  await expect.poll(async () => Number(await critical.textContent())).toBeLessThanOrEqual(before);
  await expect(page.locator('.hole-item small').first()).toContainText('ft');
  await page.getByRole('button', { name: 'm', exact: true }).click();
  await expect(page.locator('.hole-item small').first()).toContainText(' m');
});

test('opens the safety report and tee signs', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('button', { name: 'Safety report' }).click();
  const report = page.locator('.report-page').first();
  await expect(report).toContainText('Disc golf course safety report');
  await expect(report).toContainText('Riverbend Park (demo)');
  await expect(report.locator('.report-holes tbody tr')).toHaveCount(9);
  await expect(page.locator('.report-plan svg')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#document-view')).toBeHidden();

  await page.getByRole('button', { name: 'Tee signs' }).click();
  await expect(page.locator('.sign-page')).toHaveCount(9);
  await expect(page.locator('.sign-page svg text').filter({ hasText: 'Picnic Grove' })).toHaveCount(
    1,
  );
  await page.locator('[data-doc="close"]').click();
  await expect(page.locator('#document-view')).toBeHidden();
});

test('exports the layout as GeoJSON', async ({ page }) => {
  await openDemo(page);
  await page.locator('[data-action="toggle-menu"]').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Export layout (GeoJSON)' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('riverbend-park-demo.throwzone.geojson');
  const path = await download.path();
  const { readFile } = await import('node:fs/promises');
  const collection = JSON.parse(await readFile(path, 'utf8'));
  expect(collection.type).toBe('FeatureCollection');
  expect(collection.throwzone.schema).toBe('throwzone/project@1');
  expect(
    collection.features.filter((f: { properties: { tz: string } }) => f.properties.tz === 'hole'),
  ).toHaveLength(9);
});

test('keeps the layout after a reload', async ({ page }) => {
  await openDemo(page);
  await page.locator('#course-name').fill('Hilltop Park');
  await page.locator('#course-name').press('Enter');
  await page.waitForTimeout(600);
  await page.goto('/');
  await expect(page.locator('#course-name')).toHaveValue('Hilltop Park');
  await expect(page.locator('.hole-item')).toHaveCount(9);
});

test('shows version details in About', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-action="toggle-menu"]').click();
  await page.getByRole('menuitem', { name: 'About Throwzone' }).click();
  await expect(page.getByTestId('build-version')).toHaveText(/^\d+\.\d+\.\d+\+build\.\S+$/);
  await page.getByRole('button', { name: 'Close' }).click();
});
