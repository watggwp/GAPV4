'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const apiActivity = require('../../server/apiActivity');
const UserAccessLogsGAP = require('../../server/middleware/userAccessLogs');

function fakePool() {
    const calls = [];
    return {
        calls,
        executeQuery: async (sql, params) => {
            calls.push([sql, params]);
            return { insertId: 1, affectedRows: 1 };
        },
    };
}

function fakeRes() {
    const res = { statusCode: null, ended: false };
    res.status = (code) => { res.statusCode = code; return res; };
    res.end = () => { res.ended = true; return res; };
    return res;
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

test('handler answers 204 and saves for a matching session', async () => {
    const pool = fakePool();
    const res = fakeRes();
    await apiActivity.handler(pool)({
        session: { user_id: 7, account_type: 1 },
        body: { app: 'doctor', events: [{ k: 2, p: '/report', l: 'บันทึก', t: Date.now() }] },
    }, res);
    assert.equal(res.statusCode, 204);
    assert.ok(res.ended);
    await flush();
    const insert = pool.calls.find(([sql]) => /INSERT INTO activity_log/.test(sql));
    assert.ok(insert, 'activity_log insert happened');
    assert.deepEqual(insert[1].slice(0, 2), [1, 7]);
});

test('handler answers 204 and saves nothing without session', async () => {
    const pool = fakePool();
    const res = fakeRes();
    await apiActivity.handler(pool)({
        session: undefined,
        body: { app: 'admin', events: [{ k: 1, p: '/', t: Date.now() }] },
    }, res);
    assert.equal(res.statusCode, 204);
    await flush();
    assert.equal(pool.calls.length, 0);
});

test('handler answers 204 even when the DB fails', async () => {
    const res = fakeRes();
    const pool = { executeQuery: async () => { throw new Error('db down'); } };
    const originalError = console.error;
    const logged = [];
    console.error = (...args) => logged.push(args);
    try {
        await apiActivity.handler(pool)({
            session: { user_id: 5, account_type: 2 },
            body: { app: 'farmer', events: [{ k: 1, p: '/house', t: Date.now() }] },
        }, res);
        await flush();
        await flush();
    } finally {
        console.error = originalError;
    }
    assert.equal(res.statusCode, 204);
    assert.equal(logged[0][0], '[activity]');
});

test('access middleware skips /api/activity', async () => {
    const pool = fakePool();
    let nextCalled = false;
    await UserAccessLogsGAP(pool)(
        { path: '/api/activity', session: { user_id: 7, account_type: 1 } },
        {},
        () => { nextCalled = true; }
    );
    assert.ok(nextCalled);
    assert.equal(pool.calls.length, 0);
});

test('access middleware still logs other paths', async () => {
    const pool = fakePool();
    await UserAccessLogsGAP(pool)(
        { path: '/api/doctor/check', session: { user_id: 7, account_type: 1 } },
        {},
        () => {}
    );
    assert.equal(pool.calls.length, 1);
    assert.match(pool.calls[0][0], /user_access_logs/);
});

test('route accepts a text/plain beacon body', async () => {
    const express = require('express');
    const http = require('node:http');
    const pool = fakePool();
    const app = express();
    app.use(express.json()); // as in configExpress: skips text/plain
    app.use((req, res, next) => { req.session = { user_id: 7, account_type: 1 }; next(); });
    apiActivity(app, pool);
    const server = app.listen(0);
    try {
        const body = JSON.stringify({ app: 'doctor', events: [{ k: 1, p: '/report', l: '', t: Date.now() }] });
        const status = await new Promise((resolve, reject) => {
            const req = http.request({
                port: server.address().port, path: '/api/activity', method: 'POST',
                headers: { 'content-type': 'text/plain;charset=UTF-8' },
            }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
            req.on('error', reject);
            req.end(body);
        });
        assert.equal(status, 204);
        await flush();
        assert.ok(pool.calls.some(([sql]) => /INSERT INTO activity_log/.test(sql)), 'beacon body was parsed and saved');
    } finally {
        server.close();
    }
});
