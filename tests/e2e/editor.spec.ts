/**
 * The writing desk under astro dev, on its own copy of the fixtures
 * (see serve.ts). These tests write to that copy, one after another.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const posts = path.resolve('.e2e/dev-content/posts');

test.describe.configure({ mode: 'serial' });

async function ready(page: Page) {
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
}

async function saved(page: Page) {
  await expect(page.locator('[data-status]')).toHaveText(/^Saved/);
}

test('write, drop in a photo, publish: it appears on the home page', async ({ page }) => {
  await page.goto('/admin/');
  await page.getByRole('button', { name: 'New post' }).click();
  await expect(page).toHaveURL(/\/admin\/edit\/untitled(-\d+)?\/$/);
  await ready(page);
  await expect(page.getByLabel('Title')).toBeFocused();

  await page.keyboard.type('Low water at the pier');
  await page.keyboard.press('Enter');
  await page.keyboard.type('The pier stood up out of the mud on its long black legs.');

  // Saved on its own, and the address followed the title.
  await expect(page).toHaveURL('/admin/edit/low-water-at-the-pier/');
  const file = path.join(posts, 'low-water-at-the-pier', 'index.md');
  await expect.poll(() => readFile(file, 'utf8')).toContain('on its long black legs.');
  await saved(page);

  const preview = page.frameLocator('iframe[title="Preview of the post"]');
  await expect(preview.locator('h1')).toHaveText('Low water at the pier');
  await expect(preview.locator('.prose')).toContainText('long black legs');

  // Drop a photo onto the text.
  const photo = await readFile(path.join(posts, 'a-roll-from-the-coast', 'harbour.jpg'));
  const dataTransfer = await page.evaluateHandle((base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], 'Pier at Dusk.jpg', { type: 'image/jpeg' }));
    return transfer;
  }, photo.toString('base64'));
  await page.locator('.cm-content').dispatchEvent('drop', { dataTransfer });
  await expect(page.locator('.cm-content')).toContainText(/!\[.*\]\(\.\/pier-at-dusk\.jpg\)/);
  await expect.poll(() => readFile(file, 'utf8')).toContain('![](./pier-at-dusk.jpg)');
  await saved(page);
  await expect(preview.locator('.prose picture img')).toHaveCount(1);

  // The photo has no description: publishing asks once.
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.locator('[data-status]')).toContainText('no description');
  await page.getByRole('button', { name: 'Publish anyway' }).click();
  await expect(page.locator('[data-status]')).toHaveText('Published');
  await expect(page.getByLabel('Date')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  expect(await readFile(file, 'utf8')).toMatch(
    /^---\ntitle: Low water at the pier\ndate: \d{4}-\d{2}-\d{2}\ndraft: false\n---\n/,
  );

  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Low water at the pier' })).toHaveAttribute(
    'href',
    '/posts/low-water-at-the-pier/',
  );
});

test('a post changed on disk is never overwritten without asking', async ({ page }) => {
  const file = path.join(posts, 'notes-on-slowness', 'index.md');
  const original = await readFile(file, 'utf8');
  await page.goto('/admin/edit/notes-on-slowness/');
  await ready(page);
  const banner = page.getByRole('alert');

  // Unsaved typing here, and meanwhile the file changes elsewhere.
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' A line of mine.');
  await writeFile(
    file,
    original.replace('Some loose thoughts', 'Edited elsewhere, some loose thoughts'),
  );
  await page.keyboard.press('ControlOrMeta+s');
  await expect(banner).toContainText('This post changed on disk');
  expect(await readFile(file, 'utf8')).not.toContain('A line of mine.');

  // Reload takes the version on disk.
  await banner.getByRole('button', { name: 'Reload' }).click();
  await expect(banner).toBeHidden();
  await expect(page.getByLabel('Description')).toHaveValue(/^Edited elsewhere/);
  await expect(page.locator('.cm-content')).not.toContainText('A line of mine.');

  // Keep mine writes over it, on purpose.
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' Mine, again.');
  await writeFile(file, `${await readFile(file, 'utf8')}\nTheirs.\n`);
  await page.keyboard.press('ControlOrMeta+s');
  await expect(banner).toBeVisible();
  await banner.getByRole('button', { name: 'Keep mine' }).click();
  await saved(page);
  const final = await readFile(file, 'utf8');
  expect(final).toContain('Mine, again.');
  expect(final).not.toContain('Theirs.');
});

test('the API refuses requests from another origin', async ({ request }) => {
  const response = await request.post('/admin/api/posts', {
    data: {},
    headers: { origin: 'http://elsewhere.example' },
  });
  expect(response.status()).toBe(403);
});
