import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {launch} from './browser.mjs';
import {fixtures} from './mock-strava.mjs';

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

async function scan(button='.btn.scan') {
    mock.requests.length = 0;
    await page.click(button);
    await page.waitForSelector('.btn.cancel');
    await page.waitForSelector('.btn.scan');
}


test('is linked in the menu and reads nothing until asked', async () => {
    assert.equal(await page.locator('.sauce-options-menu-group a[href="/sauce/friends"]').count(), 1);
    assert.equal(mock.requests.length, 0);
});

test('shows a spinner until the page is rendered', async () => {
    const spinner = selector => page.waitForFunction(selector => {
        const el = document.querySelector(selector);
        return el?.checkVisibility() && el.clientHeight > 200 && !el.innerText.trim() &&
            getComputedStyle(el, '::before').animationName === 'sauce-page-loading';
    }, selector);
    const libs = Promise.withResolvers();
    mock.libsReady = libs.promise;
    try {
        await page.reload({waitUntil: 'commit'});
        await spinner('#error404');
        assert.ok(await page.isVisible('#global-footer'));
        // Then the page waits for its own template and data
        await page.waitForFunction(() => self.sauce?.template?.getTemplate);
        await page.evaluate(() => {
            const {getTemplate} = sauce.template;
            const ready = new Promise(resolve => self.continueLoading = resolve);
            sauce.template.getTemplate = (...args) => ready.then(() => getTemplate(...args));
        });
        libs.resolve();
        await spinner('#sauce-friends-view');
        await page.evaluate(() => self.continueLoading());
        await page.waitForSelector('.btn.scan');
        assert.equal(await page.$eval('#sauce-friends-view', el => getComputedStyle(el, '::before').content), 'none');
    } finally {
        libs.resolve();
        mock.libsReady = null;
    }
});

test('can be cancelled', async () => {
    await page.click('.btn.scan');
    await page.waitForFunction(() =>
        document.querySelector('.sauce-bicycle')?.getAttribute('aria-valuenow') >= 2);
    await page.click('.btn.cancel');
    await page.waitForSelector('.btn.scan');
    const count = mock.requests.length;
    await page.waitForTimeout(500);
    assert.equal(mock.requests.length, count);
    assert.equal(await page.locator('.results').count(), 0);
});

test('a cancelled count is resumed', async () => {
    const before = lookups().length;
    await scan();
    assert.ok(before >= 2);
    assert.ok(before + lookups().length <= 9 + 1);  // Only the one that was cancelled is repeated
});

test('keyboard focus stays when the page is rendered', async () => {
    await page.press('input[name="year"]', 'ArrowDown');
    await page.waitForSelector('.results', {state: 'detached'});
    await page.waitForFunction(() => document.activeElement.name === 'year');
    await page.keyboard.press('ArrowUp');
    await page.waitForSelector('.results');
});

test('an activity missing on Strava does not stop the count', async () => {
    mock.missing = 9005;
    try {
        await scan('.btn.rescan');
    } finally {
        mock.missing = null;
    }
    assert.equal(await page.locator('section.error').count(), 0);
    assert.match(await page.innerText('.summary'), /\b9\b/);
});

test('counts all activities of the year with pauses', async () => {
    await scan('.btn.rescan');
    assert.deepEqual(await rows(), ['Ada Example|2|2|1|0|5', 'Ben Sample|1|1|0|1|3', 'Cleo <i>Test</i>|1|0|0|0|1']);
    assert.deepEqual((await page.locator('.results th').allInnerTexts()).slice(1),
                     ['Rides', 'Runs', 'Walks & hikes', 'Other', 'Total']);
    assert.match(await page.innerText('.summary'), /\b7\b.*\b9\b/);
    const {requests} = mock;
    assert.equal(requests.length, 2 + 9);  // Stops at the page with the first activity of 2025
    assert.ok(requests.slice(1).every((x, i) => x.ts - requests[i].ts >= 150));
});

test('builds a bicycle and rides away with it', async () => {
    await page.click('.btn.rescan');
    const bicycle = page.locator('.sauce-bicycle');
    const progress = async () => Number(await bicycle.getAttribute('aria-valuenow'));
    await page.waitForSelector('.sauce-bicycle[aria-valuenow]:not([aria-valuenow="0"])');
    const started = await progress();
    assert.equal(await bicycle.getAttribute('aria-valuemax'), '9');
    // Continues when a setting is changed
    await page.uncheck('input[name="following-only"]');
    await page.check('input[name="following-only"]');
    assert.ok(started > 0 && await progress() >= started);
    assert.match(await page.innerText('.checking'), /[1-9] \/ 9/);
    await page.waitForSelector('.sauce-bicycle.finished');
    assert.equal(await progress(), 9);
    assert.ok(await page.isDisabled('.btn.cancel'));
    await page.waitForSelector('.btn.scan');
    assert.equal(await bicycle.count(), 0);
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

function lookups() {
    return mock.requests.map(x => x.path.match(/activity\/([0-9]+)/)?.[1]).filter(x => x);
}

test('an update only looks up new activities, a full count all of them', async () => {
    const original = fixtures.activities;
    try {
        const [first, ...others] = original;
        fixtures.activities = [
            {...first, id: 9100, name: 'New ride', athletes: [first.athletes[1]]},
            first,
            ...others.filter(x => x.id !== 9006),  // Deleted
        ];
        await scan();
        assert.deepEqual(lookups(), ['9100']);
        assert.deepEqual(await rows(), [
            'Ada Example|2|2|1|0|5', 'Ben Sample|2|1|0|1|4', 'Stranger Danger|1|1|0|0|2',
        ]);
        await scan();
        assert.deepEqual(lookups(), []);
        await scan('.btn.rescan');
        assert.equal(lookups().length, 9);
    } finally {
        fixtures.activities = original;
    }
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

test('an update finds people who uploaded a recent activity late', async () => {
    const original = fixtures.activities;
    try {
        const [ride] = original;
        const recent = {...ride, id: 9200, start_date_local_raw: Math.floor(Date.now() / 1000), athletes: []};
        fixtures.activities = [recent];
        await page.goto(`https://www.strava.com/sauce/friends?year=${new Date().getFullYear()}`);
        await page.waitForSelector('.btn.scan');
        await scan();
        assert.deepEqual(await rows(), []);
        recent.athletes = ride.athletes;
        await scan();
        assert.deepEqual(lookups(), ['9200']);
        assert.deepEqual(await rows(), ['Ada Example|1|1', 'Ben Sample|1|1']);
    } finally {
        fixtures.activities = original;
    }
});
