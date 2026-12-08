// Activity log: records page changes and clicks on clickable elements, sends them in batches.
// Never reads what the user typed. If sending fails the batch is dropped and the app carries on.
// spec: docs/superpowers/specs/2026-12-08-activity-log-design.md

export const TARGET_SELECTOR = [
    'button', 'a', 'select', 'summary', '[data-log]',
    '[role=button]', '[role=menuitem]', '[role=tab]', '[role=option]', '[role=switch]',
    'input[type=checkbox]', 'input[type=radio]', 'input[type=submit]', 'input[type=button]',
].join(',');

const KIND_PAGE = 1;
const KIND_CLICK = 2;
const LABEL_MAX = 60;
const REPEAT_MS = 1000;
const FLUSH_MS = 10000;
const ID_SEGMENT = /^(\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[A-Za-z0-9_-]{21,})$/i;

export function normalizePath(pathname, basename = '') {
    let path = pathname || '/';
    if (basename && (path === basename || path.startsWith(basename + '/'))) {
        path = path.slice(basename.length);
    }
    const parts = path.split('/').filter(Boolean).map((part) => (ID_SEGMENT.test(part) ? ':id' : part));
    return '/' + parts.join('/');
}

export function findTarget(el) {
    if (!el || typeof el.closest !== 'function') return null;
    const target = el.closest(TARGET_SELECTOR);
    if (!target || el.closest('[data-log-ignore]')) return null;
    return target;
}

function clean(text) {
    return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, LABEL_MAX) : '';
}

export function labelOf(el) {
    for (const name of ['data-log', 'aria-label', 'title']) {
        const value = clean(el.getAttribute(name));
        if (value) return value;
    }
    const text = clean(typeof el.innerText === 'string' ? el.innerText : el.textContent);
    if (text) return text;
    const img = el.querySelector && el.querySelector('img[alt]');
    const alt = img ? clean(img.getAttribute('alt')) : '';
    return alt || String(el.tagName || '').toLowerCase();
}

export function createQueue({ send, now = Date.now, flushSize = 20 }) {
    let events = [];
    const lastSeen = new Map();

    function flush(useBeacon = false) {
        if (!events.length) return;
        const batch = events;
        events = [];
        try {
            send(batch, useBeacon);
        } catch {
            // logging must never break the app
        }
    }

    function push(k, p, l) {
        const t = now();
        const key = `${k}|${p}|${l}`;
        const last = lastSeen.get(key);
        if (last !== undefined && t - last < REPEAT_MS) return;
        lastSeen.set(key, t);
        if (lastSeen.size > 200) lastSeen.clear();
        events.push({ k, p, l, t });
        if (events.length >= flushSize) flush(false);
    }

    return { push, flush, size: () => events.length };
}

let started = false;

// app: 'admin' | 'doctor' | 'farmer'. host: API origin + subpath (as clientMo builds it).
export function startActivityLog(app, { host = '', basename = '' } = {}) {
    if (started || typeof window === 'undefined' || typeof document === 'undefined') return;
    started = true;
    const url = `${host}/api/activity`;

    const send = (events, useBeacon) => {
        const body = JSON.stringify({ app, events });
        if (useBeacon && navigator.sendBeacon) {
            navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }));
            return;
        }
        fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body,
            credentials: 'include',
            keepalive: true,
        }).catch(() => {});
    };
    const queue = createQueue({ send });

    let lastPage = null;
    const recordPage = () => {
        const page = normalizePath(window.location.pathname, basename);
        if (page === lastPage) return;
        lastPage = page;
        queue.push(KIND_PAGE, page, '');
    };

    document.addEventListener('click', (event) => {
        try {
            const target = findTarget(event.target);
            if (!target) return;
            queue.push(KIND_CLICK, normalizePath(window.location.pathname, basename), labelOf(target));
        } catch {
            // ignore
        }
    }, true);

    for (const method of ['pushState', 'replaceState']) {
        const original = window.history[method];
        window.history[method] = function (...args) {
            const result = original.apply(this, args);
            recordPage();
            return result;
        };
    }
    window.addEventListener('popstate', recordPage);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') queue.flush(true);
    });
    setInterval(() => queue.flush(false), FLUSH_MS);
    recordPage();
}
