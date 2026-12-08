'use strict';

// POST /api/activity — batches of page/click events from the three web apps.
// Always answers 204 straight away; the write happens afterwards and never affects the response.

const Pool = require('./connectPool');
const { resolveUser, sanitizeEvents, createActionCache, saveEvents } = require('./core/activityLog');

function handler(pool) {
    const query = (sql, params) => pool.executeQuery(sql, params);
    const cache = createActionCache(query);
    return async (req, res) => {
        res.status(204).end();
        const user = resolveUser(req.session, req.body && req.body.app);
        if (!user) return;
        const events = sanitizeEvents(req.body);
        saveEvents(query, cache, user, events).catch((err) => console.error('[activity]', err));
    };
}

module.exports = function apiActivity(app, pool = new Pool()) {
    app.post('/api/activity', handler(pool));
};
module.exports.handler = handler;
