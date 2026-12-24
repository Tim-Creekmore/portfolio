import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// TRACE (DESIGN.md "TRACE"): Backtrace on /telemetry and The Thread on /receipts. The suite's build reads the
// fallback feed and the frozen fixtures, so every number here comes from those files, never from live data.
const read = (...p) => JSON.parse(readFileSync(join(process.cwd(), 'src', 'data', ...p), 'utf8'));
const fb = { manifest: read('fallback', 'manifest.json'), edges: read('fallback', 'edges.json'), nodes: read('fallback', 'nodes.json') };
const git = read('fixtures', 'git-activity.json');
const receipts = read('fixtures', 'receipts.json');
const DAY = 864e5, start = Date.parse(fb.manifest.window.start + 'T00:00:00Z');
const dateAt = (i) => new Date(start + i * DAY).toISOString().slice(0, 10);
const idx = (date) => Math.round((Date.parse(date + 'T00:00:00Z') - start) / DAY);
const count = (k, date) => fb.edges[k].counts[idx(date)];
const total = (k, date) => fb.edges[k].counts.slice(0, idx(date) + 1).reduce((a, b) => a + b, 0);
const pub = fb.edges['shorts>youtube'].counts;
const daysOut = pub.map((v, i) => (v ? dateAt(i) : null)).filter(Boolean);   // days a Short went public
const jobs = (date) => fb.nodes.clipper.jobs.map((j) => [j.name, j.days[idx(date)]]).filter((j) => j[1] !== 'none');
const failedDay = daysOut.find((d) => jobs(d).some((j) => j[1] === 'fail') && d >= git.repos.homelab.first) ?? daysOut.find((d) => jobs(d).some((j) => j[1] === 'fail'));
const okDay = [...daysOut].reverse().find((d) => jobs(d).every((j) => j[1] === 'ok') && d >= git.repos.homelab.first && count('dash>clipper', d) === 0);
const shorts = (n) => `${n} ${n === 1 ? 'Short' : 'Shorts'} went public`;
const CHAMPAGNE = 'rgb(201, 167, 124)';
const ids = (loc) => loc.evaluateAll((els) => els.map((e) => e.dataset.id));

test.describe('B · Backtrace on /telemetry', () => {
  test('desktop: an output and a day light the path that made it, with that day’s counts', async ({ page }) => {
    await page.goto('/telemetry/');
    await page.locator('#tl-insp-body [data-trace="shorts"]').click();
    // it starts on the newest day a Short went public
    const last = daysOut[daysOut.length - 1];
    await expect(page.locator('html')).toHaveAttribute('data-tl-trace', 'shorts');
    await expect(page.locator('#tl-date')).toHaveText(last);
    await expect(page).toHaveURL(new RegExp(`day=${last}&trace=shorts$`));
    // Back goes to the day before that one came out; pick a plain day from there by link
    await page.locator('#tl-rail .prev').click();
    await expect(page.locator('#tl-date')).toHaveText(daysOut[daysOut.length - 2]);
    await page.locator('#tl-rail .next').click();
    await expect(page.locator('#tl-date')).toHaveText(last);

    await page.goto(`/telemetry/?trace=shorts&day=${okDay}`);
    const n = count('shorts>youtube', okDay);
    await expect(page.locator('#tl-insp-body h3')).toHaveText(shorts(n));
    await expect(page.locator('#tl-insp-body .when')).toHaveText(okDay);
    await expect(page.locator('#tl-beat')).toContainText(shorts(n));
    // the path, and only the path
    expect((await ids(page.locator('#tl-harness .nd.tr'))).sort()).toEqual(['clipper', 'homelab', 'shorts', 'twitch', 'youtube']);
    expect((await page.locator('#tl-lit path').evaluateAll((els) => els.map((e) => e.getAttribute('class').split(' ')[0])))).toEqual(['auto', 'auto', 'auto', 'host']);
    await expect(page.locator('#tl-harness .nd[data-id="pipeline"]')).toHaveCSS('opacity', '0.15');
    await expect(page.locator('#tl-harness .nd[data-id="clipper"]')).toHaveCSS('opacity', '1');
    await expect(page.locator('#tl-harness .nd[data-id="clipper"] .rg')).toHaveCSS('stroke', CHAMPAGNE);
    await expect(page.locator('#tl-lit path').first()).toHaveCSS('stroke', CHAMPAGNE);
    await expect(page.locator('#tl-lit path').first()).toHaveCSS('stroke-width', '1px');
    // the day's counts, on the wires and in the steps (not the totals to date)
    for (const k of ['twitch>clipper', 'clipper>shorts', 'shorts>youtube']) {
      const c = count(k, okDay);
      if (c) await expect(page.locator(`#tl-harness .wl.tr [data-tot="${k}"]`)).toHaveText(String(c));
    }
    const steps = page.locator('#tl-insp-body .steps li');
    await expect(steps.nth(0)).toContainText(`YouTube`);
    await expect(steps.nth(0)).toContainText(shorts(n));
    await expect(steps.nth(1)).toContainText(new RegExp(`^Shorts output${count('clipper>shorts', okDay)} clips? made Gold$`));
    for (const [name] of jobs(okDay)) await expect(steps.nth(2)).toContainText(`${name} ok`);
    await expect(steps.nth(3)).toContainText(new RegExp(`${count('twitch>clipper', okDay)} VODs? mined`));
    await expect(steps.nth(4)).toContainText('Homelab runs on');
    // the rail's strip is this output's days
    await expect(page.locator('#tl-rail .strip rect.b')).toHaveCount(daysOut.length);
    await expect(page.locator('#tl-rail .ends')).toContainText('Shorts went public a day');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test('a failed day: the broken ring, the word FAILED, no red', async ({ page }) => {
    await page.goto(`/telemetry/?trace=shorts&day=${failedDay}`);
    const ring = page.locator('#tl-harness .nd[data-id="clipper"] .rg');
    await expect(page.locator('#tl-harness .nd[data-id="clipper"]')).toHaveClass(/\btf\b/);
    await expect(ring).toHaveCSS('stroke-dasharray', '43.87px, 6.4px');
    await expect(ring).toHaveCSS('stroke', CHAMPAGNE);
    await expect(page.locator('#tl-harness .nd[data-id="clipper"] .pg')).toBeHidden();
    const [name] = jobs(failedDay).find((j) => j[1] === 'fail');
    await expect(page.locator('#tl-insp-body .steps .fx.fail')).toContainText([`${name} FAILED`]);
    await expect(page.locator('#tl-insp-body .when')).toHaveText(`${failedDay} · a job FAILED that day`);
    await expect(page.locator('#tl-beat')).toContainText('a job FAILED that day');
    await expect(page.locator('#tl-insp-body h3')).toHaveText(shorts(count('shorts>youtube', failedDay)));
    // a day with no failure has a whole ring again
    await page.goto(`/telemetry/?trace=shorts&day=${okDay}`);
    await expect(page.locator('#tl-harness .nd[data-id="clipper"]')).not.toHaveClass(/\btf\b/);
    await expect(page.locator('#tl-beat')).not.toContainText('FAILED');
  });

  test('the trace is in the link beside view, sel and day; End trace and Esc restore the view', async ({ page }) => {
    const url = `/telemetry/?sel=clipper&day=${okDay}&trace=shorts`;
    await page.goto(url);
    await expect(page.locator('html')).toHaveAttribute('data-tl-trace', 'shorts');
    await expect(page.locator('#tl-date')).toHaveText(okDay);
    await expect(page.locator('#tl-insp-body h3')).toHaveText(shorts(count('shorts>youtube', okDay)));
    await page.waitForTimeout(300);   // the link settles after a scrub
    await expect(page).toHaveURL(new RegExp(`\\?sel=clipper&day=${okDay}&trace=shorts$`));
    await page.reload();
    await expect(page.locator('#tl-insp-body h3')).toHaveText(shorts(count('shorts>youtube', okDay)));
    const end = page.locator('#tl-rail .end');
    await expect(end).toBeVisible();
    await end.click();
    // back to the selection it started from, on the same day
    await expect(page).toHaveURL(new RegExp(`\\?sel=clipper&day=${okDay}$`));
    await expect(page.locator('html')).not.toHaveAttribute('data-tl-trace', /./);
    await expect(page.locator('#tl-insp-body h3')).toHaveText('Stream Clipper');
    await expect(page.locator('#tl-harness .nd[data-id="clipper"]')).toHaveClass(/\bsel\b/);
    await expect(page.locator('#tl-harness .tr')).toHaveCount(0);
    await expect(page.locator('#tl-lit path')).toHaveCount(0);
    await expect(end).toBeHidden();
    await expect(page.locator('#tl-rail .play')).toHaveText('Step through');
    await expect(page.locator('#tl-harness [data-tot="twitch>clipper"]')).toHaveText(String(total('twitch>clipper', okDay)));
    await expect(page.locator('#tl-rail .strip .bt').first()).toBeAttached();
    await expect(page.locator('#tl-rail .ends')).toContainText('Commits a day');
    await expect(page.locator('#tl-beat')).not.toContainText('Trace');
    // from rest: Esc ends it and nothing is selected; another output swaps the trace
    await page.goto('/telemetry/');
    await page.locator('#tl-insp-body [data-trace="calls"]').click();
    await expect(page).toHaveURL(/trace=calls$/);
    expect(await ids(page.locator('#tl-harness .nd.tr'))).toEqual(expect.arrayContaining(['receipts', 'pipeline', 'desk', 'nflverse']));
    await page.keyboard.press('Escape');
    await expect(page.locator('#tl-insp-body h3')).toHaveText('The whole system');
    await expect(page).not.toHaveURL(/trace=|sel=/);
    // a trace that isn't one, or on the other tab, is ignored and leaves the link
    await page.goto('/telemetry/?trace=nope');
    await expect(page.locator('#tl-insp-body h3')).toHaveText('The whole system');
    await expect(page).toHaveURL(/\/telemetry\/$/);
    await page.goto('/telemetry/?view=timeline&trace=shorts');
    await expect(page.locator('html')).not.toHaveAttribute('data-tl-trace', /./);
  });

  test('a Waiver Lab video: the pipeline’s calls and commits that day, the voice by hand, the timer', async ({ page }) => {
    const v = fb.edges['pipeline>waiver'].counts, day = dateAt(v.lastIndexOf(1));
    const calls = [...receipts.graded, ...receipts.open].filter((c) => c.made_on === day).length, commits = git.repos.pipeline.days[day];
    await page.goto(`/telemetry/?trace=video&day=${day}`);
    await expect(page.locator('#tl-insp-body h3')).toHaveText('1 video published');
    const body = page.locator('#tl-insp-body .steps');
    if (calls) await expect(body).toContainText(`${calls} ${calls === 1 ? 'call' : 'calls'} logged that day`);
    if (commits) await expect(body).toContainText(`${commits} ${commits === 1 ? 'commit' : 'commits'} that day`);
    await expect(body).toContainText('the voice, recorded by hand');
    await expect(body).toContainText('nflverse, Sleeper, ESPN data');
    await expect(body).toContainText('not on the live feed');
    const pulls = count('dash>waiver', day);
    if (pulls) await expect(body).toContainText(`${pulls} stats pull`);
    // the hand wire keeps its dashes when lit; no player name ever reaches this page
    await expect(page.locator('#tl-lit path.hand')).toHaveCSS('stroke-dasharray', '6px, 5px');
    const text = await page.locator('main').innerText();
    for (const c of [...receipts.graded, ...receipts.open]) expect(text).not.toContain(c.name);
  });

  test('reduced motion: the whole path is there at once, no walk, no pulses; Step through points at each station', async ({ page }) => {
    await page.goto(`/telemetry/?trace=shorts&day=${okDay}`);
    await expect(page.locator('html')).toHaveClass(/tl-now/);
    for (const p of await page.locator('#tl-lit path').all()) {
      await expect(p).toHaveCSS('animation-name', 'none');
      await expect(p).toHaveCSS('opacity', '1');
    }
    await expect(page.locator('#tl-harness .nd.tr').first()).toHaveCSS('animation-name', 'none');
    await expect(page.locator('#tl-pulses circle')).toHaveCount(0);
    const play = page.locator('#tl-rail .play');
    await expect(play).toHaveText('Step through');
    await play.click();
    await expect(page.locator('#tl-insp-body .steps li.cur')).toHaveText(/^YouTube/);
    expect(await ids(page.locator('#tl-harness .nd.cur'))).toEqual(['youtube']);
    await play.click();
    await expect(page.locator('#tl-insp-body .steps li.cur')).toHaveText(/^Shorts/);
    await expect(page.locator('#tl-date')).toHaveText(okDay);   // it steps the path, not the day
  });

  test('with motion: the path walks backward from the output, and Replay walks it again', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'no-preference', viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.goto(`/telemetry/?trace=shorts&day=${okDay}`);
    await expect(page.locator('html')).not.toHaveClass(/tl-now/);
    const lit = page.locator('#tl-lit path');
    // solid wires are drawn from the output's end (a negative dash offset), one turn after another
    await expect(lit.first()).toHaveCSS('animation-name', 'tl-back');
    expect(await lit.evaluateAll((els) => els.map((e) => e.style.getPropertyValue('--i')))).toEqual(['2', '1', '0', '3']);
    await expect(page.locator('#tl-rail .play')).toHaveText('Replay');
    // scrubbing to another day shows it at once; Replay walks again
    await page.locator('#tl-rail input[type=range]').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('html')).toHaveClass(/tl-now/);
    await expect(page.locator('#tl-rail .play')).toHaveText('Replay');
    await page.locator('#tl-rail .play').click();
    await expect(page.locator('html')).not.toHaveClass(/tl-now/);
    // Back walks the day before, and the button still says Replay
    await page.locator('#tl-rail .prev').click();
    await expect(page.locator('html')).not.toHaveClass(/tl-now/);
    await expect(page.locator('#tl-rail .play')).toHaveText('Replay');
    await page.locator('#tl-rail .end').click();
    await expect(page.locator('#tl-rail .play')).toHaveText('Replay build');
    await context.close();
  });

  test('phone: tapping an output folds the rack to the path; Back / Next / End trace; End restores the rack', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/telemetry/?day=${okDay}`);
    const rows = page.locator('#tl-rack li[data-id]');
    const all = await rows.count();
    await expect(page.locator('#tl-hint')).toHaveText('Tap an output to trace it back');
    await page.locator('#u-shorts summary').click();
    await expect(page.locator('html')).toHaveAttribute('data-tl-trace', 'shorts');
    await expect(page.locator('#tl-hint')).toHaveText('Trace · Shorts · read up = back');
    await expect(page.locator('#tl-date')).toHaveText(okDay);
    expect(await ids(page.locator('#tl-rack li[data-id]:visible'))).toEqual(['twitch', 'clipper', 'shorts', 'youtube', 'homelab']);
    // each row carries that day's facts
    await expect(page.locator('#u-youtube .tfx')).toHaveText(shorts(count('shorts>youtube', okDay)));
    await expect(page.locator('#u-twitch .tfx')).toHaveText(new RegExp(`^${count('twitch>clipper', okDay)} VODs? mined$`));
    await expect(page.locator('#u-shorts .tfx')).toHaveText(new RegExp(`^${count('clipper>shorts', okDay)} clips? made Gold$`));
    await expect(page.locator('#u-homelab .tfx')).toHaveText('runs on');
    await expect(page.locator('#u-shorts .body')).toBeHidden();
    // the arcs of the path are lit, champagne, 1px
    await expect(page.locator('#tl-rack .arcs path.lit')).toHaveCount(4);
    await expect(page.locator('#tl-rack .arcs path.lit').first()).toHaveCSS('stroke', CHAMPAGNE);
    // the rail: three buttons, each a 44px target
    await expect(page.locator('#tl-rail .play')).toBeHidden();
    for (const b of ['.prev', '.next', '.end']) {
      const box = await page.locator(`#tl-rail ${b}`).boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await page.locator('#tl-rail .prev').click();
    await expect(page.locator('#tl-date')).toHaveText(daysOut[daysOut.indexOf(okDay) - 1]);
    await page.locator('#tl-rail .next').click();
    await expect(page.locator('#tl-date')).toHaveText(okDay);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // End trace: the whole rack is back, the output is the open row
    await page.locator('#tl-rail .end').click();
    await expect(page.locator('#tl-rack li[data-id]:visible')).toHaveCount(all);
    await expect(page.locator('#tl-rack .tfx')).toHaveCount(0);
    await expect(page.locator('#u-shorts .body')).toBeVisible();
    await expect(page.locator('#tl-rail .play')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`\\?sel=shorts&day=${okDay}$`));
    // a failed day, by link: the machine's row wears the broken ring and says FAILED
    await page.goto(`/telemetry/?trace=shorts&day=${failedDay}`);
    await expect(page.locator('#u-clipper')).toHaveClass(/\btf\b/);
    await expect(page.locator('#u-clipper .tfx .fail')).toContainText(['FAILED']);
    // tapping the traced row again ends the trace and closes it
    await page.locator('#u-shorts summary').click();
    await expect(page.locator('html')).not.toHaveAttribute('data-tl-trace', /./);
    await expect(page.locator('#u-shorts .body')).toBeHidden();
  });
});

test.describe('A · The Thread on /receipts', () => {
  const n = 6;   // the sixth graded call
  const c = receipts.graded[n - 1];
  const sameDay = [...receipts.graded, ...receipts.open].filter((x) => x.made_on === c.made_on).length;
  const commits = git.repos.pipeline.days[c.made_on];
  const row = (page, k) => page.locator('#graded li.call').nth(k - 1);

  test('desktop: a row opens its thread beside the list, joined by one line; one at a time; Esc and Close', async ({ page }) => {
    await page.goto('/receipts/');
    const li = row(page, n), thread = li.locator('.thread');
    await li.locator('summary').scrollIntoViewIfNeeded();
    await li.locator('summary').click();
    await expect(thread).toBeVisible();
    await expect(thread.locator('.th-h')).toContainText(`Trace · call ${n} of ${receipts.graded.length}`);
    // ledger -> pipeline (that day's calls and commits) -> sources -> workstation
    const st = thread.locator('.st');
    await expect(st.nth(0)).toContainText('Receipts ledger');
    await expect(st.nth(0)).toContainText(`${c.hit ? 'Hit' : 'Miss'} graded through week ${receipts.data_through_week}`);
    await expect(st.nth(0)).toContainText(`ledger of ${receipts.date}`);
    await expect(st.nth(1)).toContainText('Waiver Lab pipeline');
    await expect(st.nth(1)).toContainText(`logged ${c.made_on}`);
    await expect(st.nth(1)).toContainText(`${sameDay} ${sameDay === 1 ? 'call' : 'calls'} that day`);
    if (commits) await expect(st.nth(1)).toContainText(`${commits} ${commits === 1 ? 'commit' : 'commits'} that day`);
    await expect(st.nth(1)).toContainText(c.youtube ? 'went out on YouTube' : 'Not on YouTube');
    await expect(thread.locator('.st.leaf .nm')).toHaveText(['nflverse source', 'Sleeper source', 'ESPN data source']);
    await expect(st.last()).toContainText('Workstation');
    await expect(st.last()).toContainText('not on the live feed');
    // it stands to the right of the list, and one champagne line joins the row to it
    await expect(thread).toHaveCSS('position', 'fixed');
    const a = await li.boundingBox(), b = await thread.boundingBox();
    expect(b.x).toBeGreaterThan(a.x + a.width);
    expect(b.x + b.width).toBeLessThanOrEqual(1440);
    const join = page.locator('#th-join path');
    await expect(join).toHaveAttribute('d', /^M[\d.]+ [\d.]+H[\d.]+V[\d.]+H[\d.]+$/);
    await expect(join).toHaveCSS('stroke', CHAMPAGNE);
    await expect(li.locator('.res i')).toHaveCSS('outline-color', CHAMPAGNE);
    await expect(row(page, n + 1)).toHaveCSS('opacity', '0.42');
    // another row takes over
    await row(page, n + 2).locator('summary').click();
    await expect(row(page, n + 2).locator('.thread')).toBeVisible();
    await expect(thread).toBeHidden();
    await expect(page.locator('.call details[open]')).toHaveCount(1);
    // Esc closes; so does the button, and focus goes back to the row
    await page.keyboard.press('Escape');
    await expect(page.locator('.call details[open]')).toHaveCount(0);
    await expect(join).toHaveAttribute('d', '');
    await expect(row(page, n + 1)).toHaveCSS('opacity', '1');
    await li.locator('summary').click();
    await thread.locator('[data-close]').click();
    await expect(thread).toBeHidden();
    await expect(li.locator('summary')).toBeFocused();
    // the row itself closes it too
    await li.locator('summary').click();
    await expect(thread).toBeVisible();
    await li.locator('summary').click();
    await expect(thread).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test('an open call’s thread says when it will be graded', async ({ page }) => {
    const o = receipts.open[0];
    await page.goto('/receipts/');
    const li = page.locator('#open li.call').first();
    await li.locator('summary').click();
    await expect(li.locator('.th-h')).toContainText('Trace · open call');
    await expect(li.locator('.st').first()).toContainText(`Open graded after week ${o.window[1]}`);
    await expect(li.locator('.st').nth(1)).toContainText(`logged ${o.made_on}`);
  });

  test('phone: the thread opens under its row, reads down, and the tapped row stays under the finger', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/receipts/');
    const li = row(page, n), thread = li.locator('.thread');
    await li.locator('summary').scrollIntoViewIfNeeded();
    await li.locator('summary').click();
    await expect(thread).toBeVisible();
    await expect(thread).toHaveCSS('position', 'static');
    const s = await li.locator('summary').boundingBox(), t = await thread.boundingBox();
    expect(t.y).toBeGreaterThanOrEqual(s.y + s.height - 1);
    expect(t.x + t.width).toBeLessThanOrEqual(390);
    // read down = back: ledger first, workstation last
    const ys = await thread.locator('.st .nm').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
    expect([...ys].sort((x, y) => x - y)).toEqual(ys);
    await expect(thread.locator('.st .nm').first()).toContainText('Receipts ledger');
    await expect(thread.locator('.st .nm').last()).toContainText('Workstation');
    await expect(row(page, n + 1)).toHaveCSS('opacity', '1');
    // a row further down: the thread above closes, and the tapped row doesn't jump
    const next = row(page, n + 2).locator('summary');
    await next.scrollIntoViewIfNeeded();
    const before = (await next.boundingBox()).y;
    await next.click();
    await expect(thread).toBeHidden();
    await expect(row(page, n + 2).locator('.thread')).toBeVisible();
    await expect.poll(async () => Math.abs((await next.boundingBox()).y - before)).toBeLessThan(2);
    // the close button is a 44px target
    const close = row(page, n + 2).locator('[data-close]');
    expect((await close.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await close.click();
    await expect(page.locator('.call details[open]')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});
