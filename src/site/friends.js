/* global sauce, jQuery */

sauce.ns('friendsPage', async ns => {
    'use strict';

    const L = sauce.locale;
    const H = L.human;

    await Promise.all([
        L.init(),
        sauce.propDefined('Backbone'),
        sauce.propDefined('currentAthlete'),
        sauce.proxy.connected,
    ]);
    const view = await import(sauce.getURL('/src/site/view.mjs'));
    const {Bicycle} = await import(sauce.getURL('/src/site/bicycle.mjs'));
    const athleteId = Number(self.currentAthlete.id);


    class PageView extends view.SauceView {
        static tpl = 'friends.html';
        static localeNS = 'friends';

        get events() {
            return {
                'change input[name="year"]': 'onYearChange',
                'change input[name="following-only"]': 'onFollowingOnlyChange',
                'click .btn.scan': 'onScanClick',
                'click .btn.rescan': 'onRescanClick',
                'click .btn.cancel': 'onCancelClick',
                'click tr.person': 'onPersonClick',
            };
        }

        async init(...args) {
            await super.init(...args);
            this.maxYear = new Date().getFullYear();
            this.scanner = new sauce.friends.FriendsScanner(athleteId);
            this.scanner.addEventListener('progress', ev => this.showProgress(ev.data));
            this.expanded = new Set();
            this.followingOnly = (await sauce.storage.getPref('friends.followingOnly')) ?? true;
            const year = Number(new URLSearchParams(location.search).get('year'));
            await this.loadYear(this.isValidYear(year) ? year : this.maxYear);
        }

        isValidYear(year) {
            return Number.isInteger(year) && year >= 1970 && year <= this.maxYear;
        }

        async loadYear(year) {
            this.year = year;
            this.error = null;
            this.scan = null;
            const scan = await sauce.friends.getScan(athleteId, year);
            if (this.year === year) {
                this.scan = scan;
            }
        }

        async render(...args) {
            const focused = this.el.contains(document.activeElement) && document.activeElement.name;
            await super.render(...args);
            if (focused) {
                this.el.querySelector(`input[name="${focused}"]`).focus();
            }
            // Other settings can be changed during a scan, that must not restart the bicycle
            this.el.querySelector('.bicycle')?.replaceWith(this.bicycle.el);
            this.updateProgress();
        }

        async renderAttrs() {
            const activities = this.scan ? this.scan.activities : [];
            const {people, groups, withFriends} = sauce.friends.countFriends(activities, {
                followingOnly: this.followingOnly,
                selfId: athleteId,
            });
            return {
                year: this.year,
                maxYear: this.maxYear,
                followingOnly: this.followingOnly,
                scanning: this.scanning,
                scan: this.scan,
                error: this.error,
                people,
                groups,
                groupNames: await L.getMessagesObject(groups, 'friends'),
                expanded: this.expanded,
                summary: await L.getMessage('friends_summary',
                                            [H.number(withFriends), H.number(activities.length)]),
                // Local start times are stored as if they were UTC
                humanDay: x => H.date(x, {style: 'monthDay', timeZone: 'UTC'}),
            };
        }

        /* The scan never settles if the browser kills the background worker, so watch its heartbeat */
        async runScan(options) {
            this.silentChecks = 0;
            let interval;
            const lost = new Promise((_, reject) => {
                interval = setInterval(() => {
                    if (++this.silentChecks > 6) {
                        reject(new Error('Lost connection to the background worker'));
                    }
                }, 5000);
            });
            try {
                return await Promise.race([this.scanner.scan(this.year, options), lost]);
            } finally {
                clearInterval(interval);
            }
        }

        showProgress(progress) {
            this.silentChecks = 0;
            if (this.scanning && progress.total !== undefined) {
                this.progress = progress;
                this.bicycle.setProgress(progress.done, progress.total);
                this.updateProgress();
            }
        }

        updateProgress() {
            if (!this.progress || !this.el.querySelector('.scan-progress')) {
                return;
            }
            const {done, total} = this.progress;
            this.el.querySelector('.listing').classList.add('hidden');
            this.el.querySelector('.checking').classList.remove('hidden');
            this.el.querySelector('.checking .count').textContent = `${H.number(done)} / ${H.number(total)}`;
        }

        async onYearChange(ev) {
            const year = Number(ev.currentTarget.value);
            if (!this.isValidYear(year)) {
                ev.currentTarget.reportValidity();
                return;
            }
            await this.loadYear(year);
            history.replaceState(null, null, `${location.pathname}?year=${this.year}`);
            await this.render();
        }

        async onFollowingOnlyChange(ev) {
            this.followingOnly = ev.currentTarget.checked;
            await sauce.storage.setPref('friends.followingOnly', this.followingOnly);
            await this.render();
        }

        onPersonClick(ev) {
            if (ev.target.closest('a')) {
                return;
            }
            const group = ev.currentTarget.closest('tbody');
            const expanded = group.classList.toggle('expanded');
            group.querySelector('.expander').setAttribute('aria-expanded', expanded);
            // Remembered by person so it survives the next render
            this.expanded[expanded ? 'add' : 'delete'](Number(group.dataset.id));
        }

        async onScanClick() {
            await this.updateScan();
        }

        async onRescanClick() {
            await this.updateScan({full: true});
        }

        async updateScan(options) {
            if (this.scanning) {
                return;
            }
            this.scanning = true;
            this.error = null;
            this.progress = null;
            this.bicycle = new Bicycle();
            await this.render();
            try {
                const scan = await this.runScan(options);
                if (scan) {
                    this.scan = scan;
                    await this.finishProgress();
                }
            } catch(e) {
                console.error('Friends scan error:', e);
                this.error = e.message;
            } finally {
                this.scanning = false;
            }
            await this.render();
        }

        async finishProgress() {
            if (!this.progress) {
                return;  // Nothing had to be looked up
            }
            const {total} = this.progress;
            this.showProgress({done: total, total});
            this.el.querySelector('.btn.cancel').disabled = true;
            await this.bicycle.rideAway();
        }

        async onCancelClick(ev) {
            ev.currentTarget.disabled = true;
            await this.scanner.cancel();
        }
    }


    async function load() {
        const $page = jQuery(document.getElementById('error404'));
        $page.empty();
        $page.removeClass();  // removes all
        $page[0].id = 'sauce-friends-view';
        document.title = `${await L.getMessage('menu_friends')} | Sauce`;
        ns.pageView = new PageView({el: $page});
        await ns.pageView.render();
    }


    if (['interactive', 'complete'].indexOf(document.readyState) === -1) {
        addEventListener('DOMContentLoaded', load);
    } else {
        load();
    }
});
