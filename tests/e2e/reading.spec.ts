/**
 * The public site, as built: astro build + astro preview, on a copy of the
 * fixtures (see serve.ts).
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const newestFirst = [
  'Light leaks',
  'On grain and waiting',
  'A roll from the coast',
  'Notes on slowness',
  'On the unreasonable pleasure of waiting a whole week to see what you photographed',
  'The first roll',
];

test('home lists the latest posts, newest first, without drafts', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Pilleum');
  await expect(page.locator('.wordmark')).toHaveText('pilleum');
  await expect(page.locator('.post-list__title')).toHaveText(newestFirst);
  await expect(page.getByText('Letters I didn’t send')).toHaveCount(0);
  // Every fixture post fits on the home page, so there's no "All posts" link to repeat the nav.
  await expect(page.getByRole('link', { name: 'All posts, by year' })).toHaveCount(0);
});

test('reading pages ship no JavaScript beyond the small theme script', async ({ page }) => {
  for (const url of ['/', '/posts/a-roll-from-the-coast/', '/archive/', '/topics/film/']) {
    await page.goto(url);
    const scripts = await page
      .locator('script')
      .evaluateAll((elements) =>
        elements.map((s) => ({ src: s.getAttribute('src'), bytes: s.textContent?.length ?? 0 })),
      );
    expect(scripts, url).toHaveLength(1);
    expect(scripts[0]?.src, url).toBeNull();
    expect(scripts[0]?.bytes, url).toBeLessThan(1024);
  }
});

test('photos come as AVIF and WebP srcsets, sized, the first one eager', async ({ page }) => {
  await page.goto('/posts/a-roll-from-the-coast/');
  const photos = page.locator('.prose picture.photo');
  await expect(photos).toHaveCount(8);

  const first = photos.first();
  await expect(first.locator('source[type="image/avif"]')).toHaveAttribute(
    'srcset',
    /\s480w, .+\s800w, .+\s1200w/,
  );
  await expect(first.locator('source[type="image/webp"]')).toHaveAttribute('srcset', /\s1600w/);
  await expect(first.locator('source').first()).toHaveAttribute('sizes', /52rem/);
  const img = first.locator('img');
  await expect(img).toHaveAttribute('alt', 'The harbour at low tide, boats resting on the mud');
  await expect(img).toHaveAttribute('loading', 'eager');
  await expect(img).toHaveAttribute('fetchpriority', 'high');
  await expect(img).toHaveAttribute('width', /^\d+$/);
  await expect(img).toHaveAttribute('height', /^\d+$/);
  await expect(photos.nth(1).locator('img')).toHaveAttribute('loading', 'lazy');
  expect(
    await img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth),
  ).toBeGreaterThan(0);

  await expect(page.locator('.post-meta')).toContainText('19 October 2026');
  await expect(page.locator('.post-meta')).toContainText('min read');
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\.jpe?g$/);
});

test('previous and next lead to the neighbouring posts', async ({ page }) => {
  await page.goto('/posts/on-grain-and-waiting/');
  const nav = page.getByRole('navigation', { name: 'More posts' });
  await expect(nav.locator('a[rel="prev"]')).toContainText('A roll from the coast');
  await expect(nav.locator('a[rel="next"]')).toContainText('Light leaks');
  await nav.locator('a[rel="next"]').click();
  await expect(page).toHaveURL('/posts/light-leaks/');
  await expect(page.locator('a[rel="next"]')).toHaveCount(0);
  await expect(page.locator('a[rel="prev"]')).toContainText('On grain and waiting');
});

test('the archive groups posts by year', async ({ page }) => {
  await page.goto('/archive/');
  await expect(page.locator('h2')).toHaveText(['2026', '2025', '2024']);
  await expect(page.locator('main li')).toHaveCount(newestFirst.length);
});

test('topics count published posts and lead to them', async ({ page }) => {
  await page.goto('/topics/');
  const film = page.getByRole('link', { name: /film/ });
  await expect(film).toBeVisible();
  await film.click();
  await expect(page).toHaveURL('/topics/film/');
  await expect(page.locator('.post-list__title')).toHaveText([
    'Light leaks',
    'On grain and waiting',
    'A roll from the coast',
    'On the unreasonable pleasure of waiting a whole week to see what you photographed',
    'The first roll',
  ]);
});

test('search finds a word from the body, all from the keyboard', async ({ page }) => {
  await page.goto('/archive/');
  await page.keyboard.press('/');
  await expect(page).toHaveURL('/search/');
  await expect(page.getByRole('searchbox')).toBeFocused();
  await page.keyboard.type('diesel');
  const result = page.locator('.result').first();
  await expect(result).toContainText('A roll from the coast');
  await expect(result.locator('mark')).toHaveText('diesel');
  await expect(page).toHaveURL('/search/?q=diesel');
  await page.keyboard.press('ArrowDown');
  await expect(result).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/posts/a-roll-from-the-coast/');
});

test('the theme follows the system, and a chosen one sticks with no flash', async ({ browser }) => {
  const context = await browser.newContext({
    colorScheme: 'dark',
    baseURL: 'http://localhost:4400',
  });
  const page = await context.newPage();
  // Note the theme at the moment <body> first exists, before anything paints.
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.body) return;
      (window as unknown as { themeAtBody: string }).themeAtBody =
        document.documentElement.dataset.theme ?? 'none';
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  const themeAtBody = () =>
    page.evaluate(() => (window as unknown as { themeAtBody: string }).themeAtBody);

  await page.goto('/');
  expect(await themeAtBody()).toBe('dark');
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  await page.goto('/archive/');
  expect(await themeAtBody()).toBe('light');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
    'rgb(240, 239, 235)',
  );
  await context.close();
});

test('an unknown address gets the 404 page', async ({ page }) => {
  const response = await page.goto('/no-such-frame/');
  expect(response?.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('There’s nothing on this frame.');
  await expect(page.getByRole('link', { name: 'Back to the beginning' })).toBeVisible();
});

test('the build holds no editor and no drafts', async ({ request }) => {
  const dist = path.resolve('.e2e/dist');
  const files = (await readdir(dist, { recursive: true })).map(String);
  expect(files.filter((f) => /admin|desk/i.test(f))).toEqual([]);
  expect(files.filter((f) => f.includes('letters-i-didnt-send'))).toEqual([]);
  const text = (
    await Promise.all(
      files
        .filter((f) => /\.(html|js|css|json)$/.test(f))
        .map((f) => readFile(path.join(dist, f), 'utf8')),
    )
  ).join('\n');
  expect(text).not.toContain('Letters I didn’t send');
  expect(text).not.toMatch(/\/admin\/|codemirror|pilleum-admin/i);
  expect((await request.get('/admin/')).status()).toBe(404);
});
