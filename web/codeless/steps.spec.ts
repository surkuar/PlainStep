/**
 * The step runner itself, checked against small local pages: how a target is
 * picked when more than one element matches. No demo site needed.
 */
import fs from 'node:fs';
import path from 'node:path';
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

test.describe('more step types', () => {
  test('seeValue, seeTitle and checkbox state', async ({ page }) => {
    await page.setContent(
      '<title>Settings - Demo</title><label>Name <input value="Ada"></label>' +
        '<label><input type="checkbox" checked> Minify</label><label><input type="checkbox"> Pretty print</label>',
    );
    await run(
      page,
      { seeValue: { field: 'Name', value: 'Ada' } },
      { seeTitle: 'Settings' },
      { seeChecked: { label: 'Minify' } },
      { notSeeChecked: { label: 'Pretty print' } },
    );
    await expect(run(page, { seeValue: { field: 'Name', value: 'Bob' } })).rejects.toThrow(/toHaveValue/);
  });

  test('doubleTap double-clicks', async ({ page }) => {
    await page.setContent('<label ondblclick="this.textContent = \'Editing\'">Buy milk</label>');
    await run(page, { doubleTap: 'Buy milk' }, { see: 'Editing' });
  });

  test('if runs its steps only when the target shows', async ({ page }) => {
    await page.setContent(
      '<div id="banner">We use cookies <button onclick="this.parentElement.remove()">Accept</button></div><p>Welcome</p>',
    );
    const dismiss: Step = { if: { visible: 'We use cookies', then: [{ tap: 'Accept' }], timeout: 500 } };
    await run(page, dismiss, { notSee: 'We use cookies' });
    // No banner now: the step is skipped without failing.
    await run(page, dismiss, { see: 'Welcome' });
  });

  test('upload sets files relative to the flow folder', async ({ page }, testInfo) => {
    const dir = testInfo.outputPath('flow');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    await page.setContent(
      '<label>Open SVG <input type="file" onchange="document.getElementById(\'out\').textContent = this.files[0].name"></label><p id="out"></p>',
    );
    await runSteps(page, [{ upload: { field: 'Open SVG', file: 'logo.svg' } }, { see: 'logo.svg' }], { fixed: {}, defaults: {} }, dir);
    await expect(
      runSteps(page, [{ upload: { field: 'Open SVG', file: 'nope.svg' } }], { fixed: {}, defaults: {} }, dir),
    ).rejects.toThrow(/upload: no file/);
  });

  test('download checks the file name', async ({ page }) => {
    await page.setContent('<a download="result.svg" href="data:image/svg+xml,%3Csvg%2F%3E">Download</a>');
    await run(page, { download: { tap: 'Download', name: 'result.svg' } });
    await expect(run(page, { download: { tap: 'Download', name: 'other.svg' } })).rejects.toThrow(/downloaded file name/);
  });

  test('screenshot attaches a picture to the report', async ({ page }, testInfo) => {
    await page.setContent('<h1>Hello</h1>');
    await run(page, { screenshot: 'hello' });
    expect(testInfo.attachments.map((a) => a.name)).toContain('hello');
  });
});
