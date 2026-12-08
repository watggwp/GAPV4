'use strict';

// Activity log: which page a user opened and what they clicked.
// spec: docs/superpowers/specs/2026-12-08-activity-log-design.md
// `query(sql, params)` is ConnectPool.executeQuery, injected so this file has no DB of its own.

const USER_TYPE = { doctor: 1, farmer: 2, admin: 3 };
const KINDS = new Set([1, 2]); // 1 = page, 2 = click
const MAX_EVENTS = 50;
const MAX_PAGE = 191;
const MAX_LABEL = 100;
const MAX_AGE_MS = 3600000;
const CACHE_LIMIT = 5000;
const TIMELINE_PAGE = 200;

// The three apps share one session, so only the identity of the app that sent the batch counts.
function resolveUser(session, app) {
    if (!session) return null;
    if (app === 'admin') {
        return session.role_primary === 'admin' && session.admin_id
            ? { user_type: USER_TYPE.admin, user_id: Number(session.admin_id) }
            : null;
    }
    const type = app === 'doctor' ? USER_TYPE.doctor : app === 'farmer' ? USER_TYPE.farmer : null;
    if (!type || !session.user_id || Number(session.account_type) !== type) return null;
    return { user_type: type, user_id: Number(session.user_id) };
}

function sanitizeEvents(body, now = Date.now()) {
    const events = body && Array.isArray(body.events) ? body.events.slice(0, MAX_EVENTS) : [];
    const out = [];
    for (const e of events) {
        if (!e || !KINDS.has(e.k) || typeof e.p !== 'string' || !e.p) continue;
        const t = typeof e.t === 'number' && Number.isFinite(e.t) ? e.t : now;
        out.push({
            kind: e.k,
            page: e.p.slice(0, MAX_PAGE),
            label: typeof e.l === 'string' ? e.l.slice(0, MAX_LABEL) : '',
            ts: new Date(Math.min(now, Math.max(now - MAX_AGE_MS, t))),
        });
    }
    return out;
}

// Cached ids expire after 6 h (shorter than a day), so a cached action always has a recent
// log row and the nightly orphan purge cannot delete an id this process still hands out.
const CACHE_TTL_MS = 6 * 3600000;

function createActionCache(query, now = Date.now) {
    const ids = new Map(); // key -> { id, at }
    return {
        async getActionId(kind, page, label) {
            const key = `${kind}\t${page}\t${label}`;
            const hit = ids.get(key);
            if (hit && now() - hit.at < CACHE_TTL_MS) return hit.id;
            // LAST_INSERT_ID(id) makes insertId the existing row's id when another request inserted it first.
            const result = await query(
                `INSERT INTO activity_action (kind, page, label) VALUES (?, ?, ?)
                 ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
                [kind, page, label]
            );
            if (ids.size >= CACHE_LIMIT) ids.clear();
            ids.set(key, { id: result.insertId, at: now() });
            return result.insertId;
        },
    };
}

async function saveEvents(query, cache, user, events) {
    if (!events.length) return;
    const params = [];
    for (const e of events) {
        const actionId = await cache.getActionId(e.kind, e.page, e.label);
        params.push(user.user_type, user.user_id, actionId, e.ts);
    }
    await query(
        `INSERT INTO activity_log (user_type, user_id, action_id, ts) VALUES ${events.map(() => '(?,?,?,?)').join(',')}`,
        params
    );
}

async function purgeOld(query, days = 90, chunk = 5000) {
    let total = 0;
    for (;;) {
        const result = await query(
            'DELETE FROM activity_log WHERE ts < NOW() - INTERVAL ? DAY LIMIT ?',
            [days, chunk]
        );
        total += result.affectedRows;
        if (result.affectedRows < chunk) return total;
    }
}

// Actions (page/label text) that no remaining log row uses, so labels do not outlive the 90 days.
async function purgeOrphanActions(query) {
    const result = await query(
        'DELETE a FROM activity_action a LEFT JOIN activity_log l ON l.action_id = a.id WHERE l.id IS NULL'
    );
    return result.affectedRows;
}

// One user's events, newest first, TIMELINE_PAGE rows per page.
function queryTimeline(query, { user_type, user_id, st, et, page = 0 }) {
    return query(
        `SELECT l.ts, a.kind, a.page, a.label
         FROM activity_log l
         JOIN activity_action a ON a.id = l.action_id
         WHERE l.user_type = ? AND l.user_id = ? AND l.ts BETWEEN ? AND ?
         ORDER BY l.ts DESC, l.id DESC
         LIMIT ? OFFSET ?`,
        [user_type, user_id, st, et, TIMELINE_PAGE, page * TIMELINE_PAGE]
    );
}

module.exports = {
    USER_TYPE,
    TIMELINE_PAGE,
    queryTimeline,
    resolveUser,
    sanitizeEvents,
    createActionCache,
    saveEvents,
    purgeOld,
    purgeOrphanActions,
};
