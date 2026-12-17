import { test, expect } from '@playwright/test';
import { startServer } from '../../server/index.mjs';

let service;
let now = Date.now();
test.beforeAll(async () => {
  service = await startServer({ host: '127.0.0.1', port: Number(process.env.AUCTION_XI_TEST_PORT || 43121), dbPath: ':memory:', clock: () => now });
});
test.afterAll(async () => service?.close());

test('mobile and desktop menu layouts, archive, manifest and health', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Single Player' })).toBeVisible();
  await page.getByRole('button', { name: 'Play music' }).click();
  await expect.poll(() => page.locator('audio').evaluate(audio => !audio.paused && audio.readyState >= 2)).toBe(true);
  const initialClip = await page.locator('audio').getAttribute('src');
  await page.locator('audio').evaluate(audio => audio.dispatchEvent(new Event('ended')));
  await expect.poll(() => page.locator('audio').getAttribute('src')).not.toBe(initialClip);
  await page.getByRole('button', { name: 'Mute music' }).click();
  for (const width of [320, 360, 390, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width <= 430) {
      const stadium = await page.locator('.scene-stadium').boundingBox();
      expect(stadium.width).toBeGreaterThan(width * .87);
      expect(stadium.height).toBeGreaterThanOrEqual(225);
    }
    if (width !== 320) await page.screenshot({ path: testInfo.outputPath('home-' + width + '.png') });
  }
  await page.getByRole('button', { name: 'Historical Auction Archive' }).click();
  for (const year of [2025, 2026, 2027]) await expect(page.getByRole('button', { name: new RegExp(String(year)) })).toBeVisible();
  expect(await (await page.request.get('/manifest.json')).json()).toHaveProperty('display', 'standalone');
  expect((await page.request.get('/app-192.png')).ok()).toBeTruthy();
  expect(errors).toEqual([]);
});

test('two browsers share an auction, reconnect, and enter the season with their drafted XI', async ({ page, browser }, testInfo) => {
  test.setTimeout(50000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Create Room' }).click();
  await page.getByRole('button', { name: /2026/ }).click();
  await page.getByRole('button', { name: 'Set up auction' }).click();
  await page.getByLabel('Display name').fill('Captain One');
  await page.getByLabel('24-player sprint').check();
  await page.getByRole('button', { name: 'Choose franchise' }).click();
  await page.getByRole('button', { name: /Chennai Super Kings/ }).click();
  const code = await page.locator('.room-code strong').textContent();
  const friend = await browser.newContext();
  const guest = await friend.newPage();
  await guest.goto('/?room=' + code);
  await guest.getByLabel('Display name').fill('Captain Two');
  await guest.getByRole('button', { name: 'Join auction' }).click();
  await guest.getByRole('button', { name: /Mumbai Indians/ }).click();
  await guest.getByRole('button', { name: 'Ready up' }).click();
  await page.getByRole('button', { name: 'Start auction' }).click();
  await guest.getByRole('button', { name: 'React: Respect' }).click();
  await expect(page.getByLabel('MI: Respect')).toBeVisible();
  await expect(guest.locator('.player-details h2')).toHaveText(await page.locator('.player-details h2').textContent());
  const bid = page.getByRole('button', { name: /^Bid / });
  await expect(bid).toBeEnabled();
  await bid.click();
  await expect(guest.locator('.current-price')).not.toBeEmpty();
  await page.screenshot({ path: testInfo.outputPath('arena-390.png') });
  await page.getByRole('button', { name: 'My Squad' }).click();
  const dhoni = page.getByRole('img', { name: 'MS Dhoni', exact: true });
  await expect(dhoni).toBeVisible();
  await expect.poll(() => dhoni.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Show Playing XI' }).click();
  await expect(page.locator('.pitch button').first()).toBeVisible();
  await guest.reload();
  await expect(guest.locator('.player-details h2')).toBeVisible();
  for (let step = 0; step < 120; step++) {
    if (await page.getByRole('button', { name: 'Start IPL season' }).isVisible()) break;
    now += 15000;
    await page.waitForTimeout(130);
  }
  await page.getByRole('button', { name: 'Start IPL season' }).click();
  await expect(guest.getByRole('heading', { name: 'Tournament' })).toBeVisible();
  await page.getByRole('button', { name: 'Training', exact: true }).click();
  await page.getByLabel('Training focus').selectOption('bowling');
  await page.getByRole('button', { name: 'Schedule training' }).click();
  await expect(page.getByText(/Planned for match/)).toBeVisible();
  await page.getByRole('button', { name: 'Match Centre' }).click();
  await page.getByRole('button', { name: 'Start match' }).click();
  await expect(page.locator('.match-score')).toBeVisible();
  await page.getByRole('button', { name: 'Play ball', exact: true }).click();
  await expect(guest.locator('.over-track .balls b')).toHaveCount(1);
  await expect(guest.locator('[data-ball-trajectory]')).toHaveCount(1);
  await expect(guest.locator('[data-ball-trajectory] animateMotion').last()).toBeAttached();
  await expect(guest.locator('.broadcast-strip .face-match img')).toHaveCount(3);
  await page.screenshot({ path: testInfo.outputPath('match-390.png') });
  await guest.setViewportSize({ width: 1440, height: 900 });
  await guest.screenshot({ path: testInfo.outputPath('match-1440.png') });
  await page.getByRole('button', { name: 'Simulate remaining overs' }).click();
  await page.getByRole('button', { name: 'Full scorecard' }).click();
  await expect(page.getByRole('dialog', { name: 'Match scorecard' })).toBeVisible();
  await page.getByRole('button', { name: 'Close scorecard' }).click();
  await page.getByRole('button', { name: 'Standings', exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('standings-390.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await friend.close();
});
