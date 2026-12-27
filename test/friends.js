/* global addTests, sauce, assertEqual, assertEqualArray */

(function() {
    const ann = {id: 1, name: 'Ann', following: true};
    const bob = {id: 2, name: 'Bob', following: true};
    const stranger = {id: 3, name: 'Stranger', following: false};
    const self = {id: 99, name: 'Me', following: false};

    function rows({people}) {
        return people.map(x => [x.id, x.name, x.counts.rides || 0, x.counts.runs || 0, x.total].join());
    }

    addTests([
        function test_friends_sport_groups() {
            for (const x of ['Ride', 'GravelRide', 'MountainBikeRide', 'EBikeRide', 'EMountainBikeRide',
                             'VirtualRide']) {
                assertEqual(sauce.friends.getSportGroup(x), 'rides');
            }
            for (const x of ['Run', 'TrailRun', 'VirtualRun']) {
                assertEqual(sauce.friends.getSportGroup(x), 'runs');
            }
            for (const x of ['Walk', 'Hike']) {
                assertEqual(sauce.friends.getSportGroup(x), 'walks');
            }
            assertEqual(sauce.friends.getSportGroup('Swim'), 'swims');
            for (const x of ['AlpineSki', 'NordicSki', 'Snowboard']) {
                assertEqual(sauce.friends.getSportGroup(x), 'winter');
            }
            for (const x of ['Workout', 'Tennis', 'SportOfTheFuture', undefined]) {
                assertEqual(sauce.friends.getSportGroup(x), 'other');
            }
        },
        function test_friends_groups_with_people_only() {
            const r = sauce.friends.countFriends([
                {id: 10, sportType: 'Tennis', athletes: [ann]},
                {id: 11, sportType: 'Hike', athletes: [ann]},
                {id: 12, sportType: 'Walk', athletes: [ann]},
                {id: 13, sportType: 'Ride', athletes: [stranger]},
                {id: 14, sportType: 'Swim', athletes: []},
            ]);
            assertEqualArray(r.groups, ['walks', 'other']);
            assertEqual(r.people[0].counts.walks, 2);
            assertEqual(r.people[0].counts.other, 1);
            assertEqual(r.people[0].total, 3);
            assertEqualArray(r.people[0].activities.map(x => x.group), ['other', 'walks', 'walks']);
        },
        function test_friends_count_and_sort() {
            const r = sauce.friends.countFriends([
                {id: 10, sportType: 'Ride', athletes: [bob, ann]},
                {id: 11, sportType: 'Run', athletes: [bob]},
                {id: 12, sportType: 'Run', athletes: []},
                {id: 13, sportType: 'Ride', athletes: [{id: 4, name: 'Aaron', following: true}]},
            ]);
            assertEqualArray(rows(r), ['2,Bob,1,1,2', '4,Aaron,1,0,1', '1,Ann,1,0,1']);
            assertEqual(r.withFriends, 3);
        },
        function test_friends_activities_of_each_person() {
            const r = sauce.friends.countFriends([
                {id: 10, sportType: 'Ride', athletes: [ann, {...ann}, stranger]},
                {id: 11, sportType: 'Run', athletes: [bob]},
                {id: 12, sportType: 'Run', athletes: [ann]},
            ]);
            assertEqualArray(r.people.map(x => `${x.name}:${x.activities.map(a => a.id)}`),
                             ['Ann:10,12', 'Bob:11']);
        },
        function test_friends_duplicate_listing_counts_once() {
            const r = sauce.friends.countFriends([{id: 10, sportType: 'Ride', athletes: [ann, {...ann}]}]);
            assertEqualArray(rows(r), ['1,Ann,1,0,1']);
        },
        function test_friends_same_name_stays_separate() {
            const r = sauce.friends.countFriends([
                {id: 10, sportType: 'Ride', athletes: [ann, {...ann, id: 5}]},
            ]);
            assertEqual(r.people.length, 2);
        },
        function test_friends_following_only() {
            const activities = [
                {id: 10, sportType: 'Ride', athletes: [stranger, self]},
                {id: 11, sportType: 'Ride', athletes: [ann, stranger]},
                {id: 12, sportType: 'Ride', athletes: [self]},
            ];
            const following = sauce.friends.countFriends(activities, {selfId: 99});
            assertEqualArray(rows(following), ['1,Ann,1,0,1']);
            assertEqual(following.withFriends, 1);
            const all = sauce.friends.countFriends(activities, {selfId: 99, followingOnly: false});
            assertEqualArray(rows(all), ['3,Stranger,2,0,2', '1,Ann,1,0,1']);
            assertEqual(all.withFriends, 2);
        },
        function test_friends_reuse_scan() {
            const day = 86400 * 1000;
            const ts = 100 * day;
            const scan = {ts, activities: [
                {id: 10, athletes: [ann], checked: ts},
                {id: 11, athletes: [bob], checked: ts},
                {id: 12, athletes: [bob]},  // From before each activity had its own time
                {id: 13, athletes: [bob]},
                {id: 14, athletes: [bob], checked: ts},  // Deleted on Strava
            ]};
            const activities = [
                {id: 15, date: 50 * day},
                {id: 10, date: ts - 2 * day},
                {id: 11, date: ts - 3 * day},
                {id: 12, date: ts - 4 * day},
                {id: 13, date: ts - 1 * day},
            ];
            const pending = sauce.friends.reuseScan(activities, scan);
            assertEqualArray(pending.map(x => x.id), [15, 10, 13]);
            assertEqual(activities.length, 5);
            assertEqual(activities[2].athletes[0].name, 'Bob');
            assertEqual(activities[2].checked, ts);
            assertEqual(activities[3].checked, ts);
            assertEqual(sauce.friends.reuseScan(activities, undefined).length, 5);
        },
        function test_friends_sync_athletes() {
            const activities = [
                {id: 10, checked: 2, athletes: [{...stranger, name: 'New Name', following: true}]},
                {id: 11, checked: 1, athletes: [stranger, ann]},
            ];
            sauce.friends.syncAthletes(activities);
            assertEqualArray(activities[1].athletes.map(x => `${x.name}:${x.following}`),
                             ['New Name:true', 'Ann:true']);
        },
    ]);
})();
