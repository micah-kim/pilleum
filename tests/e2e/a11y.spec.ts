/**
 * axe on every public page and the writing desk, in both themes.
 * Serious and critical issues fail the test.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const site = 'http://localhost:4400';
const desk = 'http://localhost:4401';

const pages: Array<[string, string]> = [
  [site, '/'],
  [site, '/posts/a-roll-from-the-coast/'],
  [
    site,
    '/posts/on-the-unreasonable-pleasure-of-waiting-a-whole-week-to-see-what-you-photographed/',
  ],
  [site, '/archive/'],
  [site, '/topics/'],
  [site, '/topics/film/'],
  [site, '/search/?q=film'],
  [site, '/no-such-frame/'],
  [desk, '/admin/'],
  [desk, '/admin/edit/a-roll-from-the-coast/'],
];

for (const theme of ['light', 'dark'] as const) {
  for (const [base, url] of pages) {
    test(`${url} (${theme})`, async ({ browser }) => {
      const context = await browser.newContext({ baseURL: base, colorScheme: theme });
      const page = await context.newPage();
      await page.goto(url);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      if (url.startsWith('/search/')) await expect(page.locator('.result').first()).toBeVisible();
      if (url.startsWith('/admin/edit/')) {
        await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
      }
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze();
      const blocking = violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
      expect(blocking).toEqual([]);
      await context.close();
    });
  }
}
