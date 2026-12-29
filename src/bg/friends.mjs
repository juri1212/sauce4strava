/* global sauce */

import * as locks from '/src/common/jscoop/locks.mjs';
import * as net from './net.mjs';

const namespace = 'friends';
const requestPause = 200; // be gentle with Strava's servers
const heartbeatInterval = 10000;
const scanCache = new sauce.cache.TTLCache('friends-scan', Infinity);  // Expensive to redo


function scanKey(athleteId, year) {
    // Scans without the v2 only have rides and runs, so they can't be used anymore.
    return `v2-${athleteId}-${year}`;
}


async function getScan(athleteId, year) {
    return await scanCache.get(scanKey(athleteId, year));
}
sauce.proxy.export(getScan, {namespace});


/*
 * Finds who was on each activity of a year.  The raw findings are saved, not the counts, so
 * that changing the count settings does not require more Strava requests.
 */
class FriendsScanner extends sauce.proxy.Eventing {
    constructor(athleteId) {
        super();
        this.athleteId = athleteId;
        this._cancelEvent = new locks.Event();
    }

    delete() {
        // The page is gone..
        this._cancelEvent.set();
    }

    cancel() {
        this._cancelEvent.set();
    }

    /*
     * Only looks up activities that are new or recent since the last scan, unless full is set.
     * Resolves to undefined if cancelled.  An unfinished scan is saved apart, for the next one to resume.
     */
    async scan(year, {full=false}={}) {
        this._cancelEvent.clear();
        this._progress = {};
        const key = scanKey(this.athleteId, year);
        const partialKey = `${key}-partial`;
        let activities = [];
        // Throttle backoffs are long enough for the browser to suspend an otherwise idle worker.
        const heartbeat = setInterval(() => this._emitProgress(), heartbeatInterval);
        try {
            activities = await this._getActivities(year);
            const lastScan = await scanCache.get(key);
            const known = full ? [] : [
                // Older scans only have one time for all activities
                ...(lastScan?.activities || []).map(x => ({checked: lastScan.ts, ...x})),
                ...(await scanCache.get(partialKey) || []),
            ];
            const pending = sauce.friends.reuseScan(activities, known);
            for (const [i, x] of pending.entries()) {
                this._emitProgress({done: i, total: pending.length});
                x.athletes = await this._getGroupAthletes(x.id);
                x.checked = Date.now();
            }
            sauce.friends.syncAthletes(activities);
            const scan = {ts: Date.now(), activities};
            await scanCache.set(key, scan);
            await scanCache.delete(partialKey);
            return scan;
        } catch(e) {
            const checked = activities.filter(x => x.checked);
            if (checked.length) {
                await scanCache.set(partialKey, checked);
            }
            if (!this._cancelEvent.isSet()) {
                throw e;
            }
        } finally {
            clearInterval(heartbeat);
        }
    }

    _emitProgress(progress) {
        if (progress) {
            this._progress = progress;
        }
        if (!this._cancelEvent.isSet()) {
            const ev = new Event('progress');
            ev.data = this._progress;
            this.dispatchEvent(ev);
        }
    }

    async _fetchJSON(urn) {
        await Promise.race([sauce.sleep(requestPause), this._cancelEvent.wait()]);
        if (this._cancelEvent.isSet()) {
            throw new net.CancelledError();
        }
        const resp = await net.retryFetch(urn, {
            cancelEvent: this._cancelEvent,
            headers: {accept: 'application/json'},
        });
        try {
            return await resp.json();
        } catch(e) {
            // Strava returns HTML when the session is not valid.
            throw new Error(`Unexpected response from Strava (logged out?): ${urn}`);
        }
    }

    async _getActivities(year) {
        const activities = new Map(); // An upload during the scan can shift entries to the next page
        for (let page = 1;; page++) {
            const q = new URLSearchParams({new_activity_only: 'false', page});
            const data = await this._fetchJSON(`/athlete/training_activities?${q}`);
            let reachedOlderYear = false;
            for (const x of data.models) {
                // start_date_local_raw is the local start time stored as if it were UTC
                const date = x.start_date_local_raw * 1000;
                const activityYear = new Date(date).getUTCFullYear();
                if (Number.isNaN(activityYear)) {
                    throw new Error(`Unexpected activity date from Strava: ${x.id}`);
                }
                if (activityYear < year) {
                    reachedOlderYear = true;
                }
                if (activityYear === year) {
                    activities.set(x.id, {id: x.id, name: x.name, date, sportType: x.sport_type});
                }
            }
            // Activities are listed newest first
            if (reachedOlderYear || !data.models.length || page * data.perPage >= data.total) {
                return Array.from(activities.values());
            }
        }
    }

    async _getGroupAthletes(activityId) {
        let data;
        try {
            data = await this._fetchJSON(`/feed/activity/${activityId}/group_athletes`);
        } catch(e) {
            if (e.resp?.status === 404) {
                return [];  // One missing activity must not block the whole year
            }
            throw e;
        }
        return (data.athletes || []).map(x => ({
            id: Number(x.id),
            name: x.name,
            following: !!x.is_following,
        }));
    }
}
sauce.proxy.export(FriendsScanner, {namespace});
