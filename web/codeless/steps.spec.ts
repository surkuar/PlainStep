/**
 * The step runner itself, checked against small local pages: how a target is
 * picked when more than one element matches. No demo site needed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { ENV_PREFIX, runFlow, runSteps, type Step } from './steps';

const run = (page: Page, ...steps: Step[]) => runSteps(page, steps, { fixed: {}, defaults: {} });

test.describe('select without a field', () => {
  for (const { option, other } of [
    { option: 'POST', other: 'PostgreSQL' },
    { option: 'POST', other: 'post' },
    { option: 'Price (low to high)', other: 'Price low to high' },
    { option: 'a.b', other: 'axb' },
  ]) {
    test(`selects ${option} instead of ${other}`, async ({ page }) => {
      await page.setContent(`
        <select aria-label="Earlier">
          <option value="unchanged">Unchanged</option>
          <option value="other">${other}</option>
        </select>
        <select aria-label="Intended">
          <option value="unchanged">Unchanged</option>
          <option value="chosen">${option}</option>
        </select>
      `);

      await run(page, { select: { option } });

      await expect(page.getByRole('combobox', { name: 'Intended' })).toHaveValue('chosen');
      await expect(page.getByRole('combobox', { name: 'Earlier' })).toHaveValue('unchanged');
    });
  }

  for (const { name, option, text } of [
    { name: 'indentation', option: 'POST', text: '\n  POST\n' },
    { name: 'line breaks', option: 'Price (low to high)', text: 'Price (low\n to high)' },
    { name: 'non-breaking spaces', option: 'Price (low to high)', text: 'Price&nbsp;(low&nbsp;to&nbsp;high)' },
    { name: 'non-breaking padding', option: 'POST', text: '&nbsp;POST&nbsp;' },
    { name: 'repeated whitespace', option: 'Price (low to high)', text: 'Price   (low\tto high)' },
  ]) {
    test(`normalizes ${name} when matching option text`, async ({ page }) => {
      await page.setContent(`
        <select aria-label="Earlier">
          <option value="unchanged">Unchanged</option>
          <option value="other">${option} extra</option>
        </select>
        <select aria-label="Intended">
          <option value="unchanged">Unchanged</option>
          <option value="chosen">${text}</option>
        </select>
      `);

      await run(page, { select: { option } });

      await expect(page.getByRole('combobox', { name: 'Intended' })).toHaveValue('chosen');
      await expect(page.getByRole('combobox', { name: 'Earlier' })).toHaveValue('unchanged');
    });
  }

  test('uses the displayed label even when the option text or accessible name differs', async ({ page }) => {
    await page.setContent(`
      <select aria-label="Earlier">
        <option value="">Choose</option>
        <option label="US dollars" aria-label="US">US</option>
        <option label="">US</option>
      </select>
      <select aria-label="Intended">
        <option value="">Choose</option>
        <option value="country-us" label="US" aria-label="United States">US dollars</option>
      </select>
    `);

    await run(page, { select: { option: 'US' } });

    await expect(page.getByRole('combobox', { name: 'Intended' })).toHaveValue('country-us');
    await expect(page.getByRole('combobox', { name: 'Earlier' })).toHaveValue('');
  });

  test('normalizes whitespace and treats quotes literally in option labels', async ({ page }) => {
    await page.setContent(`
      <select>
        <option value="">Choose</option>
        <option value="chosen" label="  Today's&nbsp;  &quot;special&quot; ">Other</option>
      </select>
    `);

    await run(page, { select: { option: `Today's "special"` } });

    await expect(page.locator('select')).toHaveValue('chosen');
  });

  test('waits for the matching option to arrive in an open shadow root', async ({ page }) => {
    await page.setContent('<select><option>PostgreSQL</option></select><div id="host"></div>');
    await page.evaluate(() => {
      const root = document.querySelector('#host')!.attachShadow({ mode: 'open' });
      root.innerHTML = '<select><option>Choose</option></select>';
      setTimeout(() => root.querySelector('select')!.add(new Option('POST', 'chosen')), 250);
    });

    await run(page, { select: { option: 'POST' } });

    await expect(page.locator('#host select')).toHaveValue('chosen');
  });

  test('retries if the dropdown is replaced while disabled', async ({ page }) => {
    await page.setContent('<select disabled><option>Choose</option><option>POST</option></select>');
    await page.evaluate(() => {
      const original = document.querySelector('select')!;
      setTimeout(() => {
        const replacement = original.cloneNode(true) as HTMLSelectElement;
        replacement.disabled = false;
        original.replaceWith(replacement);
      }, 250);
    });

    await run(page, { select: { option: 'POST' } });

    await expect(page.locator('select')).toHaveValue('POST');
  });

  test('follows its dropdown when it is replaced and another is added above it', async ({ page }) => {
    await page.setContent('<select aria-label="Intended" disabled><option>Choose</option><option>POST</option></select>');
    await page.evaluate(() => {
      const intended = document.querySelector('select')!;
      setTimeout(() => {
        const replacement = intended.cloneNode(true) as HTMLSelectElement;
        replacement.disabled = false;
        intended.replaceWith(replacement);
        replacement.insertAdjacentHTML('beforebegin', '<select aria-label="Late"><option>Other</option></select>');
      }, 250);
    });

    await run(page, { select: { option: 'POST' } });

    await expect(page.getByRole('combobox', { name: 'Intended' })).toHaveValue('POST');
  });

  for (const style of ['display: none', 'visibility: hidden']) {
    test(`passes over an earlier dropdown with ${style}`, async ({ page }) => {
      await page.setContent(`
        <select aria-label="Menu" style="${style}"><option>Choose</option><option>POST</option></select>
        <select aria-label="Intended"><option>Choose</option><option>POST</option></select>
      `);

      await run(page, { select: { option: 'POST' } });

      await expect(page.locator('[aria-label="Intended"]')).toHaveValue('POST');
      await expect(page.locator('[aria-label="Menu"]')).toHaveValue('Choose');
    });
  }

  test('waits for a matching dropdown to be shown', async ({ page }) => {
    await page.setContent('<select style="display: none"><option>Choose</option><option>POST</option></select>');
    await page.evaluate(() => void setTimeout(() => (document.querySelector('select')!.style.display = ''), 250));

    await run(page, { select: { option: 'POST' } });

    await expect(page.locator('select')).toHaveValue('POST');
  });

  test('finds the dropdown again if it is replaced while its option is disabled', async ({ page }) => {
    await page.setContent('<select><option>Choose</option><option disabled>POST</option></select>');
    await page.evaluate(() => {
      const original = document.querySelector('select')!;
      setTimeout(() => {
        const replacement = original.cloneNode(true) as HTMLSelectElement;
        replacement.options[1].disabled = false;
        original.replaceWith(replacement);
      }, 500);
    });

    await run(page, { select: { option: 'POST' } });

    await expect(page.locator('select')).toHaveValue('POST');
  });

  test('says which option is missing and how to match it', async ({ page }) => {
    await page.setContent('<select><option value="US">US dollars</option></select>');
    page.setDefaultTimeout(500);

    await expect(run(page, { select: { option: 'US' } })).rejects.toThrow(
      /No visible, enabled dropdown offered the option "US".*full visible label.*add "field"/,
    );
  });

  test('requires full visible text rather than an earlier option value', async ({ page }) => {
    await page.setContent(`
      <select aria-label="Currency">
        <option value="unchanged">Unchanged</option>
        <option value="US">US dollars</option>
      </select>
      <select aria-label="Country">
        <option value="unchanged">Unchanged</option>
        <option value="chosen">US</option>
      </select>
    `);

    await run(page, { select: { option: 'US' } });

    await expect(page.getByRole('combobox', { name: 'Country' })).toHaveValue('chosen');
    await expect(page.getByRole('combobox', { name: 'Currency' })).toHaveValue('unchanged');
  });

  test('still selects by value when a field is specified', async ({ page }) => {
    await page.setContent(`
      <select aria-label="Currency">
        <option value="unchanged">Unchanged</option>
        <option value="US">US dollars</option>
      </select>
    `);

    await run(page, { select: { field: 'Currency', option: 'US' } });

    await expect(page.getByRole('combobox', { name: 'Currency' })).toHaveValue('US');
  });
});

test.describe('select option value collisions', () => {
  const html = `
    <select aria-label="Currency">
      <option value="">Choose</option>
      <option value="US">US dollars</option>
      <option value="country-us">US</option>
    </select>
  `;

  test('fieldless selection uses visible text when another option value collides', async ({ page }) => {
    await page.setContent(html);
    await run(page, { select: { option: 'US' } });
    await expect(page.getByRole('combobox', { name: 'Currency' })).toHaveValue('country-us');
  });

  test('explicit field selection still accepts the option value', async ({ page }) => {
    await page.setContent(html);
    await run(page, { select: { field: 'Currency', option: 'US' } });
    await expect(page.getByRole('combobox', { name: 'Currency' })).toHaveValue('US');
  });
});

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

  test('finds a monitor reading inside a link', async ({ page }) => {
    await page.setContent(`
      <div>
        <a href="/1"><span>other</span><span>90%</span></a>
        <a href="/2"><span>my-monitor</span><span>100%</span></a>
      </div>
    `);
    await run(page, { see: { text: '100%', in: 'my-monitor' } });
    await run(page, { notSee: { text: '90%', in: 'my-monitor' } });
  });

  test('finds a reading in a link with nested divs', async ({ page }) => {
    await page.setContent('<a href="/1"><div>my-monitor</div><div>100%</div></a>');
    await run(page, { see: { text: '100%', in: 'my-monitor' } });
  });

  for (const label of ['<h1>Welcome Ada</h1>', 'Ada']) {
    test(`does not match ${label} outside a plain div containing a button`, async ({ page }) => {
      await page.setContent(`<div>${label}<div><span>Bob</span> <button>Delete</button></div></div>`);
      page.setDefaultTimeout(1_000);
      await expect(run(page, { tap: { role: 'button', name: 'Delete', in: 'Ada' } })).rejects.toThrow(/no card/);
    });
  }

  test('prefers an exact match between links', async ({ page }) => {
    await page.setContent(`
      <div>
        <a href="/adam"><span>Adam</span><input type="checkbox" aria-label="Adam"></a>
        <a href="/ada"><span>Ada</span><input type="checkbox" aria-label="Ada"></a>
      </div>
    `);
    await run(page, { check: { role: 'checkbox', in: 'Ada' } });
    await expect(box(page, 'Ada')).toBeChecked();
    await expect(box(page, 'Adam')).not.toBeChecked();
    await expect(run(page, { check: { role: 'checkbox', in: 'Ad' } })).rejects.toThrow(/2 rows match "Ad"/);
  });

  test('does not tap a button in a partial link match when the exact link lacks it', async ({ page }) => {
    await page.setContent(`
      <a href="#1"><span>Ada</span></a>
      <a href="#2"><span>Adam</span> <button>Delete</button></a>
    `);
    page.setDefaultTimeout(1_000);
    await expect(run(page, { tap: { role: 'button', name: 'Delete', in: 'Ada' } })).rejects.toThrow(/timeout/i);
  });

  test('does not read a value from a partial link match when the exact link lacks it', async ({ page }) => {
    await page.setContent(`
      <a href="#1"><span>my-monitor</span><span>50%</span></a>
      <a href="#2"><span>my-monitor-2</span><span>100%</span></a>
    `);
    await expect(run(page, { see: { text: '100%', in: 'my-monitor' } })).rejects.toThrow(/visible|not found/i);
  });

  test('does not use an article heading to tap an unrelated button', async ({ page }) => {
    await page.setContent(`
      <article><h1>Welcome Ada</h1>
        <div><span>Bob</span> <button>Delete</button></div>
      </article>
    `);
    page.setDefaultTimeout(1_000);
    await expect(run(page, { tap: { role: 'button', name: 'Delete', in: 'Ada' } })).rejects.toThrow(/no card/);
  });

  test('does not read a value from a sibling card', async ({ page }) => {
    await page.setContent(`
      <div>
        <div><span>my-monitor</span> <span>50%</span></div>
        <div><span>other</span> <span>100%</span></div>
      </div>
    `);
    await expect(run(page, { see: { text: '100%', in: 'my-monitor' } })).rejects.toThrow(/no card/);
  });

  test('does not tap a button in a sibling card', async ({ page }) => {
    await page.setContent('<div><div><span>Ada</span></div><div><span>Bob</span> <button>Delete</button></div></div>');
    page.setDefaultTimeout(1_000);
    await expect(run(page, { tap: { role: 'button', in: 'Ada' } })).rejects.toThrow(/no card/);
  });

  test('does not use a heading to tap a button in an unrelated row', async ({ page }) => {
    await page.setContent('<div><h1>Welcome Ada</h1><ul><li>Bob <button>Delete</button></li></ul></div>');
    page.setDefaultTimeout(1_000);
    await expect(run(page, { tap: { role: 'button', name: 'Delete', in: 'Ada' } })).rejects.toThrow(/no card/);
  });

  test('does not look outside a matching list item for a missing target', async ({ page }) => {
    await page.setContent('<div><ul><li>Ada</li></ul><button>Edit</button></div>');
    await run(page, { notSee: { role: 'button', name: 'Edit', in: 'Ada' } });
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

test.describe('tap by text with several matches', () => {
  const clicks = (page: Page) => page.locator('body').getAttribute('data-clicks');
  const button = (id: string, text = 'Delete') =>
    `<button onclick="document.body.dataset.clicks = (document.body.dataset.clicks ?? '') + '${id} '">${text}</button>`;
  const overlay = (content: string) =>
    `<div style="position:fixed;inset:0;background:#0008"><div style="margin:200px;background:#fff">${content}</div></div>`;

  test('clicks the button in a dialog without role="dialog", not the one behind it', async ({ page }) => {
    await page.setContent(`${button('page')}${overlay(`<p>Are you sure?</p>${button('dialog')}`)}`);
    await run(page, { tap: 'Delete' }, { doubleTap: 'Delete' });
    expect(await clicks(page)).toBe('dialog dialog dialog ');
  });

  test('clicks the button in a native modal dialog', async ({ page }) => {
    await page.setContent(`${button('page')}<dialog>${button('dialog')}</dialog>`);
    await page.evaluate(() => document.querySelector('dialog')!.showModal());
    await run(page, { tap: 'Delete' });
    expect(await clicks(page)).toBe('dialog ');
  });

  test('waits for a dialog button that shows up after its backdrop', async ({ page }) => {
    await page.setContent(`${button('page')}${button('page')}${overlay('<p>Loading</p>')}`);
    await page.evaluate((html) => {
      setTimeout(() => document.querySelector('p')!.insertAdjacentHTML('afterend', html), 500);
    }, button('dialog'));
    await run(page, { tap: 'Delete' });
    expect(await clicks(page)).toBe('dialog ');
  });

  test('still clicks the first one when it is off screen or under a sticky header', async ({ page }) => {
    const header = '<div style="position:sticky;top:0;height:80px;background:#ccc">Header</div>';
    await page.setContent(
      `${header}<div style="height:1500px"></div>${button('first')}<div style="height:300px"></div>${button('second')}<div style="height:1500px"></div>`,
    );
    await run(page, { tap: 'Delete' });
    // Scroll so that the first button sits under the header and the second one is in plain view.
    await page.evaluate(() => {
      window.scrollTo(0, document.querySelector('button')!.getBoundingClientRect().top + window.scrollY - 20);
    });
    await run(page, { tap: 'Delete' });
    expect(await clicks(page)).toBe('first first ');
  });

  test('finds the uncovered button inside a web component', async ({ page }) => {
    await page.setContent(`${button('page')}${overlay('<div id="host"></div>')}`);
    await page.evaluate((html) => {
      document.querySelector('#host')!.attachShadow({ mode: 'open' }).innerHTML = html;
    }, button('dialog', '<span>Delete</span>'));
    await run(page, { tap: 'Delete' });
    expect(await clicks(page)).toBe('dialog ');
  });

  test('says what is in the way when every match is covered', async ({ page }) => {
    await page.setContent(`${button('one')}${button('two')}${overlay('<p>Saving</p>')}`);
    page.setDefaultTimeout(3_000);
    await expect(run(page, { tap: 'Delete' })).rejects.toThrow(/intercepts pointer events/);
  });
});

test.describe('time limits when the project sets none', () => {
  // Without a limit of its own, each of these steps would run into the test timeout.
  const limited = (page: Page, step: Step) => {
    test.setTimeout(6_000);
    return runFlow(page, { name: 'Limited', steps: [step] }, undefined, { startedAt: Date.now(), action: true, navigation: true });
  };
  const covered = '<a href="data:," download="a.txt">Save</a><div style="position:fixed;inset:0">Loading</div>';

  test('a covered target fails with what is in the way', async ({ page }) => {
    await page.setContent(covered);
    await expect(limited(page, { tap: 'Save' })).rejects.toThrow(/intercepts pointer events/);
  });

  test('a covered download fails with what is in the way', async ({ page }) => {
    await page.setContent(covered);
    await expect(limited(page, { download: { tap: 'Save' } })).rejects.toThrow(/intercepts pointer events/);
  });

  test('a missing target fails with what it waited for', async ({ page }) => {
    await expect(limited(page, { tap: 'Save' })).rejects.toThrow(/Timeout \d+ms exceeded[^]*Save/);
  });

  test('a missing in: row fails with what it waited for', async ({ page }) => {
    await expect(limited(page, { tap: { role: 'button', in: 'Ada' } })).rejects.toThrow(
      /Timeout \d+ms exceeded[^]*no list item or table row contains "Ada"/,
    );
  });

  test('a target that shows up late, but covered, still fails with what is in the way', async ({ page }) => {
    await page.setContent('');
    await page.evaluate((html) => setTimeout(() => (document.body.innerHTML = html), 2_500), covered);
    await expect(limited(page, { tap: 'Save' })).rejects.toThrow(/Timeout \d+ms exceeded[^]*intercepts pointer events/);
  });

  test('a page that never answers fails with its address', async ({ page }) => {
    await page.route('**/*', () => {});
    await expect(limited(page, { open: 'http://localhost/slow' })).rejects.toThrow(/Timeout \d+ms exceeded[^]*slow/);
  });

  test("the project's own page timeout still wins", async ({ page }) => {
    page.setDefaultTimeout(700);
    await expect(limited(page, { tap: 'Save' })).rejects.toThrow(/Timeout 700ms exceeded/);
  });
});

test.describe('select with a field', () => {
  test('suggests two taps for the hidden input in a custom dropdown', async ({ page }) => {
    await page.setContent(
      '<label for="codes">Accepted Status Codes</label>' +
        '<div><span>200-299</span><input id="codes" style="display:none"></div>',
    );
    page.setDefaultTimeout(1_000);
    await expect(run(page, { select: { field: 'Accepted Status Codes', option: '300-399' } })).rejects.toThrow(
      /<select>.*tap the dropdown.*tap the option/i,
    );
  });

  test('accepts a native select and a text target that resolves to its label', async ({ page }) => {
    await page.setContent(
      '<label for="sort">Sort by</label><select id="sort"><option>Name</option><option>Price</option></select>',
    );
    await run(page, { select: { field: 'Sort by', option: 'Price' } });
    await expect(page.locator('select')).toHaveValue('Price');
    await run(page, { select: { field: { text: 'Sort by' }, option: 'Name' } });
    await expect(page.locator('select')).toHaveValue('Name');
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

  test('upload can choose files from a button that opens the picker', async ({ page }, testInfo) => {
    const dir = testInfo.outputPath('flow');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'one.txt'), 'one');
    fs.writeFileSync(path.join(dir, 'two.txt'), 'two');
    await page.setContent(`<button onclick="document.querySelector('input').click()">Choose files</button>
      <input type="file" hidden multiple onchange="document.querySelector('p').textContent = Array.from(this.files, f => f.name).join(', ')"><p></p>`);
    const env = { fixed: {}, defaults: {} };
    await runSteps(page, [{ upload: { tap: 'Choose files', file: ['one.txt', 'two.txt'] } }], env, dir);
    await expect(page.locator('p')).toHaveText('one.txt, two.txt');
    await expect(runSteps(page, [{ upload: { tap: 'Choose files', file: 'missing.txt' } }], env, dir)).rejects.toThrow(/upload: no file/);
  });

  test('upload handles a file input created off the DOM on click', async ({ page }, testInfo) => {
    const file = testInfo.outputPath('report.txt');
    fs.writeFileSync(file, 'report');
    await page.setContent(`<button>Attach</button><p></p>
      <script>
        document.querySelector('button').onclick = () => {
          const input = document.createElement('input');
          input.type = 'file';
          input.onchange = () => document.querySelector('p').textContent = input.files[0].name;
          input.click();
        };
      </script>`);
    await run(page, { upload: { tap: 'Attach', file } });
    await expect(page.locator('p')).toHaveText('report.txt');
  });

  test('upload names the button when no picker opens', async ({ page }, testInfo) => {
    const file = testInfo.outputPath('report.txt');
    fs.writeFileSync(file, 'report');
    await page.setContent('<button>Attach</button>');
    page.setDefaultTimeout(1500);
    await expect(run(page, { upload: { tap: 'Attach', file } })).rejects.toThrow(
      /upload: tapping "Attach" didn't open a file picker/,
    );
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

test.describe('values from E2E_ variables stay out of the report', () => {
  const secret = 'pa"ss & word';
  const html = '<label>Password <input type="password"></label><label>Name <input></label>';
  const fill: Step = { fill: { field: 'Password', value: '${SPEC_SECRET}' } };

  test.beforeEach(() => void (process.env[`${ENV_PREFIX}SPEC_SECRET`] = secret));
  test.afterEach(() => void delete process.env[`${ENV_PREFIX}SPEC_SECRET`]);

  const failure = (page: Page, ...steps: Step[]) =>
    run(page, ...steps).then(
      () => { throw new Error('the flow should have failed'); },
      (err: Error) => `${err.message}\n${err.stack}\n${JSON.stringify((err as { matcherResult?: unknown }).matcherResult)}`,
    );

  test('the real value is typed, and stays when the flow passes', async ({ page }) => {
    await page.setContent(html);
    await run(page, fill);
    await expect(page.getByLabel('Password')).toHaveValue(secret);
  });

  test('a missing option keeps even parts of a quoted secret out of the error', async ({ page }) => {
    process.env[`${ENV_PREFIX}SPEC_SECRET`] = "private'choice";
    await page.setContent('<select><option>Other</option></select>');
    page.setDefaultTimeout(500);
    const error = await failure(page, { select: { option: '${SPEC_SECRET}' } });
    expect(error).toContain('offered the option "***"');
    expect(error).not.toMatch(/private|choice/);
  });

  test('a blocked fill does not show the value in its error', async ({ page }) => {
    await page.setContent(html.replace('type="password"', 'disabled'));
    page.setDefaultTimeout(500);
    const error = await failure(page, fill);
    expect(error).toContain('***');
    expect(error).not.toContain('word"');
    expect(error).not.toContain(secret);
  });

  test('a later failure clears only the fields that got a secret', async ({ page }) => {
    await page.setContent(html);
    const error = await failure(page, fill, { fill: { field: 'Name', value: 'Ada' } }, { see: 'Not on the page' });
    expect(error).not.toContain(secret);
    await expect(page.getByLabel('Password')).toHaveValue('***');
    await expect(page.getByLabel('Name')).toHaveValue('Ada');
  });

  test('a failed seeValue does not show the value', async ({ page }) => {
    await page.setContent(html);
    const error = await failure(page, { seeValue: { field: 'Name', value: '${SPEC_SECRET}' } });
    expect(error).toContain('***');
    expect(error).not.toContain(secret);
  });
});
