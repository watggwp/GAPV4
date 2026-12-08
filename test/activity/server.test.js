'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    USER_TYPE,
    resolveUser,
    sanitizeEvents,
    createActionCache,
    saveEvents,
    purgeOld,
    queryTimeline,
    purgeOrphanActions,
} = require('../../server/core/activityLog');

// Records every query and answers with the scripted results in order.
function fakeQuery(results = []) {
    const calls = [];
    const fn = async (sql, params) => {
        calls.push([sql, params]);
        return results.length ? results.shift() : {};
    };
    fn.calls = calls;
    return fn;
}

test('USER_TYPE matches the spec', () => {
    assert.deepEqual(USER_TYPE, { doctor: 1, farmer: 2, admin: 3 });
});

test('resolveUser picks identity by app', () => {
    const session = { user_id: 7, account_type: 1, admin_id: 3, role_primary: 'admin' };
    assert.deepEqual(resolveUser(session, 'doctor'), { user_type: 1, user_id: 7 });
    assert.deepEqual(resolveUser(session, 'admin'), { user_type: 3, user_id: 3 });
    assert.equal(resolveUser(session, 'farmer'), null);
    assert.deepEqual(resolveUser({ user_id: 5, account_type: 2 }, 'farmer'), { user_type: 2, user_id: 5 });
});

test('resolveUser returns null without matching session', () => {
    assert.equal(resolveUser(undefined, 'admin'), null);
    assert.equal(resolveUser({}, 'doctor'), null);
    assert.equal(resolveUser({ user_id: 5, account_type: 2 }, 'x'), null);
    assert.equal(resolveUser({ admin_id: 3 }, 'admin'), null); // role_primary missing
});

test('sanitizeEvents caps, trims and clamps', () => {
    const now = 1_000_000_000;
    const events = Array.from({ length: 60 }, (_, i) => ({ k: 2, p: '/a', l: `b${i}`, t: now }));
    assert.equal(sanitizeEvents({ events }, now).length, 50);

    const out = sanitizeEvents({
        events: [
            { k: 3, p: '/x', t: now },
            { k: 2, p: '', t: now },
            { k: 1, p: 'p'.repeat(300), t: now },
            { k: 2, p: '/y', l: 'l'.repeat(150), t: now + 5000 },
            { k: 1, p: '/z', t: 0 },
            { k: 1, p: '/w', t: 'soon' },
        ],
    }, now);
    assert.equal(out.length, 4);
    assert.equal(out[0].page.length, 191);
    assert.equal(out[0].label, '');
    assert.equal(out[1].label.length, 100);
    assert.equal(out[1].ts.getTime(), now);
    assert.equal(out[2].ts.getTime(), now - 3600000);
    assert.equal(out[3].ts.getTime(), now);

    assert.deepEqual(sanitizeEvents({ events: 'nope' }, now), []);
    assert.deepEqual(sanitizeEvents(undefined, now), []);
});

test('getActionId forgets cached ids after 6 hours', async () => {
    let clock = 0;
    const query = fakeQuery([{ insertId: 42 }, { insertId: 43 }]);
    const cache = createActionCache(query, () => clock);
    assert.equal(await cache.getActionId(2, '/a', 'save'), 42);
    clock = 6 * 3600000 - 1;
    assert.equal(await cache.getActionId(2, '/a', 'save'), 42);
    assert.equal(query.calls.length, 1);
    clock = 6 * 3600000;
    assert.equal(await cache.getActionId(2, '/a', 'save'), 43);
    assert.equal(query.calls.length, 2);
});

test('getActionId reuses id on duplicate', async () => {
    const query = fakeQuery([{ insertId: 42 }]);
    const cache = createActionCache(query);
    assert.equal(await cache.getActionId(2, '/a', 'save'), 42);
    assert.equal(await cache.getActionId(2, '/a', 'save'), 42);
    assert.equal(query.calls.length, 1);
    assert.match(query.calls[0][0], /ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID\(id\)/);
    assert.deepEqual(query.calls[0][1], [2, '/a', 'save']);
});

test('saveEvents builds one multi-row insert', async () => {
    const query = fakeQuery();
    const cache = { getActionId: async () => 42 };
    const ts = new Date(1000);
    const events = [1, 2, 3].map(() => ({ kind: 2, page: '/a', label: 'x', ts }));
    await saveEvents(query, cache, { user_type: 3, user_id: 9 }, events);
    assert.equal(query.calls.length, 1);
    const [sql, params] = query.calls[0];
    assert.match(sql, /INSERT INTO activity_log/);
    assert.equal(sql.match(/\(\?,\?,\?,\?\)/g).length, 3);
    assert.deepEqual(params.slice(0, 4), [3, 9, 42, ts]);
    assert.equal(params.length, 12);

    const none = fakeQuery();
    await saveEvents(none, cache, { user_type: 3, user_id: 9 }, []);
    assert.equal(none.calls.length, 0);
});

test('purgeOld loops until a short chunk', async () => {
    const query = fakeQuery([{ affectedRows: 5000 }, { affectedRows: 5000 }, { affectedRows: 12 }]);
    assert.equal(await purgeOld(query), 10012);
    assert.equal(query.calls.length, 3);
    assert.deepEqual(query.calls[0][1], [90, 5000]);
    assert.match(query.calls[0][0], /DELETE FROM activity_log WHERE ts < NOW\(\) - INTERVAL \? DAY LIMIT \?/);
});

test('queryTimeline pages by 200', async () => {
    const query = fakeQuery([[{ kind: 2 }]]);
    const st = new Date(0);
    const et = new Date(1000);
    const rows = await queryTimeline(query, { user_type: 1, user_id: 7, st, et, page: 2 });
    assert.deepEqual(rows, [{ kind: 2 }]);
    const [sql, params] = query.calls[0];
    assert.match(sql, /JOIN activity_action a ON a\.id = l\.action_id/);
    assert.match(sql, /ORDER BY l\.ts DESC, l\.id DESC/);
    assert.deepEqual(params, [1, 7, st, et, 200, 400]);

    await queryTimeline(query, { user_type: 3, user_id: 1, st, et });
    assert.deepEqual(query.calls[1][1].slice(-2), [200, 0]);
});

test('purgeOrphanActions deletes actions no log row uses', async () => {
    const query = fakeQuery([{ affectedRows: 7 }]);
    assert.equal(await purgeOrphanActions(query), 7);
    assert.match(query.calls[0][0], /DELETE a FROM activity_action a LEFT JOIN activity_log l ON l\.action_id = a\.id WHERE l\.id IS NULL/);
});
