import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {launch} from './browser.mjs';

let sauce, page, mock;

before(async () => {
    sauce = await launch();
    ({page, mock} = sauce);
    page.setDefaultTimeout(20000);
    await page.goto('https://www.strava.com/sauce/friends?year=2026');
    await page.waitForSelector('.btn.scan');
});
after(() => sauce?.close());

function rows() {
    return page.$$eval('.results tr.person', trs =>
        trs.map(tr => Array.from(tr.cells).map(x => x.innerText.trim()).join('|')));
}

async function scan() {
    mock.requests.length = 0;
    await page.click('.btn.scan');
    await page.waitForSelector('.btn.cancel');
    await page.waitForSelector('.btn.scan');
}


test('is linked in the menu and reads nothing until asked', async () => {
    assert.equal(await page.locator('.sauce-options-menu-group a[href="/sauce/friends"]').count(), 1);
    assert.equal(mock.requests.length, 0);
});

test('can be cancelled', async () => {
    await page.click('.btn.scan');
    await page.waitForSelector('.checking:not(.hidden)');
    await page.click('.btn.cancel');
    await page.waitForSelector('.btn.scan');
    const count = mock.requests.length;
    await page.waitForTimeout(500);
    assert.equal(mock.requests.length, count);
    assert.equal(await page.locator('.results').count(), 0);
});

test('counts all activities of the year with pauses', async () => {
    await scan();
    assert.deepEqual(await rows(), ['Ada Example|2|2|1|0|5', 'Ben Sample|1|1|0|1|3', 'Cleo <i>Test</i>|1|0|0|0|1']);
    assert.deepEqual((await page.locator('.results th').allInnerTexts()).slice(1),
                     ['Rides', 'Runs', 'Walks & hikes', 'Other', 'Total']);
    assert.match(await page.innerText('.summary'), /\b7\b.*\b9\b/);
    const {requests} = mock;
    assert.equal(requests.length, 2 + 9);  // Stops at the page with the first activity of 2025
    assert.ok(requests.slice(1).every((x, i) => x.ts - requests[i].ts >= 150));
});

test('shows the activities of a person without requests', async () => {
    mock.requests.length = 0;
    const activities = page.locator('.results tr.activity:visible');
    assert.equal(await activities.count(), 0);
    await page.click('tr.person:has-text("Ada Example") .expander');
    assert.deepEqual(await activities.locator('a').allInnerTexts(),
                     ['Coffee ride', 'Dog walk', 'Sunday long run', 'Gravel loop', 'New Year run']);
    assert.equal(await activities.locator('a').first().getAttribute('href'), '/activities/9012');
    assert.match(await activities.last().innerText(), /\b1\b/);
    // Stays open when the page is rendered again
    await page.uncheck('input[name="following-only"]');
    await page.waitForSelector('.results tr:has-text("Stranger")');
    assert.equal(await activities.count(), 5);
    await page.check('input[name="following-only"]');
    await page.waitForSelector('.results tr:has-text("Stranger")', {state: 'detached'});
    await page.click('tr.person:has-text("Ada Example") .expander');
    assert.equal(await activities.count(), 0);
    assert.equal(mock.requests.length, 0);
});

test('columns stay in place when activities are shown', async () => {
    const widths = () => page.$$eval('.results th', ths => ths.map(x => x.getBoundingClientRect().width));
    const expander = page.locator('tr.person:has-text("Cleo") .expander');
    const {width, height} = page.viewportSize();
    for (const size of [{width, height}, {width: 390, height: 844}]) {
        await page.setViewportSize(size);
        const before = await widths();
        assert.ok(before[0] >= 150, `Name column is too narrow: ${before[0]}`);
        await expander.click();
        assert.deepEqual(await widths(), before);
        await expander.click();
    }
    await page.setViewportSize({width, height});
});

test('settings are kept and need no requests', async () => {
    mock.requests.length = 0;
    await page.uncheck('input[name="following-only"]');
    await page.waitForSelector('.results tr:has-text("Stranger")');
    await page.reload();
    await page.waitForSelector('.results');
    assert.deepEqual(await rows(), [
        'Ada Example|2|2|1|0|5', 'Ben Sample|1|1|0|1|3', 'Stranger Danger|1|1|0|0|2',
        'Cleo <i>Test</i>|1|0|0|0|1',
    ]);
    assert.equal(await page.isChecked('input[name="following-only"]'), false);
    assert.equal(mock.requests.length, 0);
});

test('shows errors and counts another year', async () => {
    await page.fill('input[name="year"]', '2025');
    await page.press('input[name="year"]', 'Tab');
    await page.waitForSelector('.results', {state: 'detached'});
    assert.match(page.url(), /year=2025$/);
    mock.override = {status: 200, body: '<html>Log in</html>'};
    await scan();
    assert.match(await page.innerText('section.error'), /logged out/);
    mock.override = {status: 403};
    await scan();
    assert.match(await page.innerText('section.error'), /403/);
    mock.override = null;
    await scan();
    assert.deepEqual(await rows(), ['Ada Example|1|0|1', 'Ben Sample|0|1|1']);
});
