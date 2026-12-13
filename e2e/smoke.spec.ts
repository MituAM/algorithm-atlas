import { expect, test, type Page } from '@playwright/test';

/** Collects console errors and uncaught exceptions for the whole test. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/**
 * Opens a route-planner module and waits for the map page to finish loading.
 * Its chunk carries MapLibre (~1 MB); with several software-rendered browsers
 * sharing the CPU, the first load alone can take tens of seconds.
 */
async function openPlanner(page: Page, module: string): Promise<void> {
  await page.goto(`/planner/${module}`);
  await expect(page.getByRole('navigation', { name: 'Planner modules' })).toBeVisible({ timeout: 60_000 });
}

for (const path of ['/', '/gallery', '/lab']) {
  test(`${path} renders without console errors`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('unknown routes show the not-found page', async ({ page }) => {
  await page.goto('/no/such/page');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test('shortest paths: all three searches run in the worker and agree', async ({ page }) => {
  const errors = watchErrors(page);
  await openPlanner(page, 'paths');

  const rows = page.locator('table tbody tr');
  await expect(rows).toHaveCount(3, { timeout: 30_000 });
  await expect(page.getByText('All three found the same cost.')).toBeVisible();

  // Switch metric and algorithm; the table must refresh and still agree.
  await page.getByRole('radio', { name: 'Fastest' }).click();
  await page.getByRole('radio', { name: 'Bidirectional' }).check();
  await expect(page.getByText('All three found the same cost.')).toBeVisible();
  await expect(page.getByText('scanned from B')).toBeVisible();

  // Jump to the end of the animation.
  const scrubber = page.getByRole('slider', { name: 'Animation position' });
  await scrubber.focus();
  await page.keyboard.press('End');
  await expect(page.getByText(/^([\d,]+) \/ \1 nodes settled$/)).toBeVisible();

  expect(errors).toEqual([]);
});

test('network design: Kruskal and Prim agree, in both link-cost modes', { tag: '@map-heavy' }, async ({ page }) => {
  const errors = watchErrors(page);
  await openPlanner(page, 'network');
  await expect(page.locator('table tbody tr')).toHaveCount(2, { timeout: 30_000 });
  await expect(page.getByText('Both trees have the same total length.')).toBeVisible();

  await page.getByRole('radio', { name: 'Along streets' }).click();
  await expect(page.getByText(/Street distances took/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Both trees have the same total length.')).toBeVisible();

  await page.getByRole('button', { name: 'Random 12' }).click();
  await expect(page.getByText('12 stations', { exact: false })).toBeVisible();
  await expect(page.getByText('Kruskal stopped after', { exact: false })).toContainText('of 66 links', {
    timeout: 30_000,
  });

  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByText('Pick at least two stations.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('resilience: the minimum cut equals the maximum flow', { tag: '@map-heavy' }, async ({ page }) => {
  const errors = watchErrors(page);
  await openPlanner(page, 'flow');
  await expect(page.getByText('Equal to the maximum flow.')).toBeVisible({ timeout: 30_000 });

  // Either algorithm can be replayed; Edmonds-Karp has one BFS per path.
  await page.getByRole('radio', { name: 'Edmonds–Karp' }).check();
  const scrubber = page.getByRole('slider', { name: 'Animation position' });
  await scrubber.focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText(/^Path 1 of \d+, each found by its own BFS/)).toBeVisible();
  await page.getByRole('radio', { name: 'Dinic' }).check();
  await expect(page.getByText('Equal to the maximum flow.')).toBeVisible();

  // Single intersections instead of zones: still consistent.
  const radius = page.getByRole('slider').first();
  await radius.focus();
  await page.keyboard.press('Home');
  await expect(page.getByText('single intersection')).toBeVisible();
  await expect(page.getByText('from 1 intersections around A')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Equal to the maximum flow.')).toBeVisible();

  await page.getByRole('button', { name: 'Swap A and B' }).click();
  await expect(page.getByText('Equal to the maximum flow.')).toBeVisible({ timeout: 30_000 });
  expect(errors).toEqual([]);
});

test('gallery: bipartite matching solves, edits and replays', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/gallery');
  await page.getByRole('link', { name: /Bipartite matching/ }).click();
  await expect(page.getByRole('heading', { name: 'Bipartite matching', level: 1 })).toBeVisible();
  await expect(page.getByText('of 5 people placed')).toBeVisible();
  await expect(page.locator('text=/^5$/').first()).toBeVisible();

  // Hall's condition: three people share two tasks, so only four can be placed.
  await page.getByRole('button', { name: "Hall's condition fails" }).click();
  await expect(page.getByText('Left out:')).toBeVisible();

  // Editing the grid re-solves: give Carmen task DB as well.
  await page.getByRole('checkbox', { name: 'Carmen can do DB' }).check();
  await expect(page.getByText('Left out:')).toBeHidden();

  // Replay from the start and step until a path that undoes earlier flow.
  await page.getByRole('button', { name: 'Needs rerouting' }).click();
  const scrubber = page.getByRole('slider', { name: 'Animation position' });
  await scrubber.fill('0');
  await expect(page.getByText('Every edge starts with zero flow.')).toBeVisible();
  let sawUndo = false;
  for (let i = 1; i <= 9 && !sawUndo; i++) {
    await scrubber.fill(String(i));
    sawUndo = (await page.locator('[aria-live=polite]').innerText()).includes('↩');
  }
  expect(sawUndo).toBe(true);
  expect(errors).toEqual([]);
});

test('gallery: project selection, baseball elimination and segmentation solve and react to edits', async ({ page }) => {
  const errors = watchErrors(page);

  await page.goto('/gallery/project-selection');
  await expect(page.getByText('53 revenue on offer − 40 minimum cut = 13')).toBeVisible();
  await page.getByLabel('Cost of VR headsets').fill('2');
  await expect(page.getByText(/= 17$/)).toBeVisible(); // VR demo (6) now pays for its headsets (2)

  await page.goto('/gallery/baseball-elimination');
  await expect(page.getByText('Iași is eliminated.')).toBeVisible();
  await expect(page.getByText(/average of 76\.3/)).toBeVisible();
  await page.getByRole('radio', { name: 'Timișoara' }).check();
  await expect(page.getByText('Timișoara can still finish first.')).toBeVisible();
  await page.getByRole('radio', { name: 'Constanța' }).check();
  await expect(page.getByText(/^Plain arithmetic: Constanța/)).toBeVisible();

  await page.goto('/gallery/image-segmentation');
  const stat = page.getByText('foreground cells').locator('..');
  const before = await stat.innerText();
  await page.getByRole('radio', { name: 'Bright' }).click();
  const grid = page.getByRole('img', { name: /Segmentation grid/ });
  await grid.scrollIntoViewIfNeeded(); // mouse coordinates are relative to the viewport
  const box = (await grid.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.88);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.88, { steps: 10 });
  await page.mouse.up();
  await expect(stat).not.toHaveText(before);

  expect(errors).toEqual([]);
});

test('closest pair: divide and conquer matches brute force with far fewer distances', { tag: '@map-heavy' }, async ({ page }) => {
  const errors = watchErrors(page);
  await openPlanner(page, 'closest');
  await expect(page.getByText('Basarab 1 and Basarab 2.')).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: '2,000' }).click();
  const rows = page.locator('table tbody tr');
  await expect(rows.nth(1)).toContainText('1,999,000', { timeout: 30_000 });
  const dc = Number((await rows.nth(0).locator('td').nth(1).innerText()).replace(/,/g, ''));
  expect(dc).toBeLessThan(20_000);

  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByText('Click the map to place at least two points.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('budget routing: the DP trades credits for time', { tag: '@map-heavy' }, async ({ page }) => {
  const errors = watchErrors(page);
  await openPlanner(page, 'budget');
  await expect(page.getByText(/paying \d+ credits/)).toBeVisible({ timeout: 30_000 });

  const slider = page.getByRole('slider').first();
  await slider.focus();
  await page.keyboard.press('Home');
  await expect(page.getByText('paying 0 credits')).toBeVisible({ timeout: 30_000 });
  const free = await page.getByText('paying 0 credits').locator('..').innerText();

  await page.keyboard.press('End');
  await expect(page.getByText(/paying (\d+) credits/)).not.toHaveText(/paying 0 credits/, { timeout: 30_000 });
  const paid = await page.getByText(/paying \d+ credits/).locator('..').innerText();
  const minutes = (s: string) => Number(/([\d.]+) min/.exec(s)![1]);
  expect(minutes(paid)).toBeLessThan(minutes(free));
  expect(errors).toEqual([]);
});

test('lab: runs an experiment in the worker, plots it and can be stopped', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/lab');
  await page.getByRole('tab', { name: /Minimum spanning tree/ }).click();
  await page.getByRole('button', { name: 'Run experiment' }).click();
  // At least three sizes measured (results can arrive faster than the assertion polls).
  await expect.poll(() => page.locator('table tbody tr').count(), { timeout: 60_000 }).toBeGreaterThanOrEqual(3);
  await expect(page.getByText(/slope \d\.\d\d/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText('Stopped.')).toBeVisible();
  // Switching experiment clears the results.
  await page.getByRole('tab', { name: /Closest pair/ }).click();
  await expect(page.locator('table')).toHaveCount(0);
  expect(errors).toEqual([]);
});
