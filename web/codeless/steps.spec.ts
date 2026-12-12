/**
 * The step runner itself, checked against small local pages: how a target is
 * picked when more than one element matches. No demo site needed.
 */
import { expect, test, type Page } from '@playwright/test';
import { runSteps, type Step } from './steps';

const run = (page: Page, ...steps: Step[]) => runSteps(page, steps, { fixed: {}, defaults: {} });

test.describe('in: picks the right row', () => {
  const item = (text: string) => `<li>${text}<input type="checkbox" aria-label="${text}"></li>`;
  const box = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });

  test('prefers the row with exactly that text', async ({ page }) => {
    await page.setContent(`<ul>${item('Buy milk')}${item('Buy milk and eggs')}</ul>`);
    await run(page, { check: { role: 'checkbox', in: 'Buy milk' } });
    await expect(box(page, 'Buy milk')).toBeChecked();
    await expect(box(page, 'Buy milk and eggs')).not.toBeChecked();
  });

  test('takes a partial match when only one row has it', async ({ page }) => {
    await page.setContent(`<ul>${item('Buy milk')}${item('Walk the dog')}</ul>`);
    await run(page, { check: { role: 'checkbox', in: 'the dog' } });
    await expect(box(page, 'Walk the dog')).toBeChecked();
  });

  test('fails when several rows match', async ({ page }) => {
    await page.setContent(`<ul>${item('Buy milk')}${item('Buy milk and eggs')}</ul>`);
    await expect(run(page, { check: { role: 'checkbox', in: 'milk' } })).rejects.toThrow(/2 rows match "milk"/);
  });

  test('uses the innermost of nested items', async ({ page }) => {
    await page.setContent(`<ul><li>Shopping<ul>${item('Buy milk')}</ul></li></ul>`);
    await run(page, { check: { role: 'checkbox', in: 'Buy milk' } });
    await expect(box(page, 'Buy milk')).toBeChecked();
  });

  test('works with table cells and a row that appears late', async ({ page }) => {
    await page.setContent('<table></table>');
    await page.evaluate(() => {
      setTimeout(() => {
        document.querySelector('table')!.innerHTML =
          '<tr><td>Ada</td><td><button>Edit</button></td></tr><tr><td>Adam</td><td><button>Delete</button></td></tr>';
      }, 300);
    });
    await run(page, { see: { role: 'button', name: 'Edit', in: 'Ada' } });
    await run(page, { notSee: { role: 'button', name: 'Delete', in: 'Ada' } });
  });
});

test.describe('see / notSee look at every match', () => {
  const html = '<p style="display:none">Out of stock</p><p>Out of stock</p>';

  test('see and waitFor pass when a later match is visible', async ({ page }) => {
    await page.setContent(html);
    await run(page, { see: 'Out of stock' }, { waitFor: { text: 'Out of stock' } });
  });

  test('notSee fails when a later match is visible', async ({ page }) => {
    test.slow();
    await page.setContent(html);
    await expect(run(page, { notSee: 'Out of stock' })).rejects.toThrow(/toHaveCount/);
  });

  test('notSee passes when every match is hidden', async ({ page }) => {
    await page.setContent('<p style="display:none">Out of stock</p>');
    await run(page, { notSee: 'Out of stock' });
  });
});

test.describe('tap by text', () => {
  const clicked = (page: Page) => page.locator('body').getAttribute('data-clicked');
  const button = '<button onclick="document.body.dataset.clicked = \'button\'">Checkout</button>';

  test('clicks the button, not an earlier heading', async ({ page }) => {
    await page.setContent(`<h1>Checkout</h1>${button}`);
    await run(page, { tap: 'Checkout' });
    expect(await clicked(page)).toBe('button');
  });

  test('gives a button a moment to appear after the heading', async ({ page }) => {
    await page.setContent('<h1>Checkout</h1>');
    await page.evaluate((html) => setTimeout(() => document.body.insertAdjacentHTML('beforeend', html), 300), button);
    await run(page, { tap: 'Checkout' });
    expect(await clicked(page)).toBe('button');
  });

  test('clicks plain text when there is no button or link', async ({ page }) => {
    await page.setContent('<div onclick="document.body.dataset.clicked = \'text\'">Checkout</div>');
    await run(page, { tap: 'Checkout' });
    expect(await clicked(page)).toBe('text');
  });
});
