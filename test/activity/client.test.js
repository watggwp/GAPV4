'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// The browser module is an ES module; Node 24 loads it via require(esm).
const {
    TARGET_SELECTOR,
    normalizePath,
    findTarget,
    labelOf,
    createQueue,
} = require('../../app/src/assets/js/activityLog.js');

// Minimal stand-in for a DOM element.
function el({ attrs = {}, text = '', tag = 'BUTTON', closest = {}, img = null, value } = {}) {
    const node = {
        tagName: tag,
        textContent: text,
        getAttribute: (name) => (name in attrs ? attrs[name] : null),
        closest: (selector) => (selector in closest ? closest[selector] : null),
        querySelector: (selector) => (selector === 'img[alt]' ? img : null),
    };
    if (value === 'throws') {
        Object.defineProperty(node, 'value', { get() { throw new Error('value was read'); } });
    }
    return node;
}

test('normalizePath', () => {
    assert.equal(normalizePath('/greenhouse/123/form'), '/greenhouse/:id/form');
    assert.equal(normalizePath('/plot/0b6f1c2e-9a1d-4c4e-8f7a-2b1c3d4e5f60/edit'), '/plot/:id/edit');
    assert.equal(normalizePath('/house/Ue3f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3'), '/house/:id');
    assert.equal(normalizePath('/gap/report/', '/gap'), '/report');
    assert.equal(normalizePath('/gap', '/gap'), '/');
    assert.equal(normalizePath('/'), '/');
    assert.equal(normalizePath('/gapx/report', '/gap'), '/gapx/report');
});

test('findTarget ignores text inputs and data-log-ignore', () => {
    assert.equal(findTarget(el()), null);

    const button = el();
    assert.equal(findTarget(el({ closest: { [TARGET_SELECTOR]: button } })), button);

    const ignored = el({ closest: { [TARGET_SELECTOR]: button, '[data-log-ignore]': {} } });
    assert.equal(findTarget(ignored), null);

    assert.equal(findTarget(null), null);
    assert.ok(!TARGET_SELECTOR.includes('input[type=text]'));
    assert.ok(!TARGET_SELECTOR.includes('textarea'));
    assert.ok(TARGET_SELECTOR.includes('[data-log]'));
});

test('labelOf trims and caps at 60', () => {
    assert.equal(labelOf(el({ attrs: { 'data-log': 'save-plot', 'aria-label': 'x' }, text: 'บันทึก' })), 'save-plot');
    assert.equal(labelOf(el({ attrs: { 'aria-label': 'ปิด' }, text: 'x' })), 'ปิด');
    assert.equal(labelOf(el({ attrs: { title: 'แก้ไข' } })), 'แก้ไข');

    const long = labelOf(el({ text: `  ชื่อ\n\n${'ก'.repeat(200)}  ` }));
    assert.equal(long.length, 60);
    assert.ok(!long.includes('\n'));
    assert.ok(long.startsWith('ชื่อ ก'));

    assert.equal(labelOf(el({ img: { getAttribute: () => 'logo' } })), 'logo');
    assert.equal(labelOf(el({ tag: 'A' })), 'a');
    assert.doesNotThrow(() => labelOf(el({ text: 'ok', value: 'throws' })));
    assert.doesNotThrow(() => labelOf(el({ tag: 'INPUT', value: 'throws' })));
});

test('createQueue drops repeats within 1 s', () => {
    let clock = 0;
    const sent = [];
    const q = createQueue({ send: (events) => sent.push(events), now: () => clock });
    q.push(2, '/a', 'save');
    clock = 500;
    q.push(2, '/a', 'save');
    assert.equal(q.size(), 1);
    clock = 1600;
    q.push(2, '/a', 'save');
    assert.equal(q.size(), 2);
    q.push(2, '/a', 'other');
    assert.equal(q.size(), 3);
});

test('createQueue sends at 20 events', () => {
    const sent = [];
    let clock = 0;
    const q = createQueue({ send: (events, beacon) => sent.push({ events, beacon }), now: () => clock });
    for (let i = 0; i < 19; i++) q.push(2, '/a', `b${i}`);
    assert.equal(sent.length, 0);
    q.push(2, '/a', 'b19');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].events.length, 20);
    assert.equal(sent[0].beacon, false);
    assert.deepEqual(sent[0].events[0], { k: 2, p: '/a', l: 'b0', t: 0 });
    assert.equal(q.size(), 0);
});

test('createQueue flush never throws and empties the queue', () => {
    const q = createQueue({ send: () => { throw new Error('offline'); } });
    q.push(1, '/a', '');
    assert.doesNotThrow(() => q.flush(true));
    assert.equal(q.size(), 0);

    let calls = 0;
    const empty = createQueue({ send: () => { calls++; } });
    empty.flush(false);
    assert.equal(calls, 0);
});
