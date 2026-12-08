# Activity Log Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record clicks on clickable elements and page changes in the admin, doctor and farmer web apps, keep them for 90 days, and let admins read one user's timeline.

**Architecture:** A shared browser module queues click and page events and sends them in batches to `POST /api/activity`. The server takes the user from the session, stores the text once in `activity_action` and the events as numbers in `activity_log`, and a nightly cron deletes events older than 90 days. The admin report page gets a timeline dialog backed by `POST /api/admin/activity/get`.

**Tech Stack:** Node 24 (CommonJS server, Express, `mysql` driver through `ConnectPool.executeQuery`), React 18 + react-router 7, MariaDB 10.4 on dev and MySQL 8.0 on prod. Tests use `node --test`. Node 24 loads the ESM browser module directly, so no jsdom is needed.

**Spec:** `docs/superpowers/specs/2026-12-08-activity-log-design.md`

## Global Constraints

- SQL must run on both MariaDB 10.4 and MySQL 8.0. Use plain `CREATE TABLE IF NOT EXISTS`, with no MariaDB-only syntax.
- Rollback SQL lives in `SQL/rollback/`, never in `SQL/migrations/`. `scripts/migrate.js` runs every `^\d+_.+\.sql$` file there.
- `user_type`: 1 = doctor, 2 = farmer, 3 = admin. `kind`: 1 = page, 2 = click.
- Column limits: `page` VARCHAR(191), `label` VARCHAR(100). Labels are cut to 60 characters on the client.
- Never read or send the `value` of form fields.
- Keep events for 90 days. The cron runs daily at 03:00 and deletes in chunks of 5,000.
- The client flushes every 10 s, when the queue reaches 20 events, and on `visibilitychange` to hidden (with `sendBeacon`). The server accepts at most 50 events per request.
- Event time comes from the client, clamped to [now − 1 h, now].
- `/api/activity` always answers 204 and never waits on the DB.
- Do not change `user_access_logs` or its report, except that the access middleware skips `/api/activity`.
- **Builder decision added here:** the three apps share one origin and one session, so one browser can be signed in as a doctor and an admin at once. The client therefore sends `app: 'admin' | 'doctor' | 'farmer'`, and the server uses only the identity that matches that app:
  - `admin` uses `admin_id` with `role_primary === 'admin'`
  - `doctor` uses `user_id` with `account_type === 1`
  - `farmer` uses `user_id` with `account_type === 2`

  With no match, the events are dropped.

## Review Focus

- **Signed out:** a beacon sent after logout or with no session returns 204 and stores nothing. Test: `resolveUser returns null without matching session` (Task 2).
- **Same browser, two roles:** a batch from the doctor app must not be stored as the admin. Test: `resolveUser picks identity by app` (Task 2).
- **Clicks on typing fields:** a click inside `<input type="text">` or `<textarea>`, or under `[data-log-ignore]`, records nothing and never reads `value`. Test: `findTarget ignores text inputs and data-log-ignore` (Task 4).
- **Very long or multi-line labels** (for example a table row with a farmer's whole address): collapse whitespace and cut to 60 characters. Test: `labelOf trims and caps at 60` (Task 4).
- **Two requests creating the same new action at once:** must not fail or create duplicates. `ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)` returns the existing id. Test: `getActionId reuses id on duplicate` (Task 2).

---

### Task 1: Tables, rollback, and DB backup check

**Files:**
- Create: `SQL/migrations/004_activity_log.sql`
- Create: `SQL/rollback/004_activity_log.down.sql`
- Commit along with: `docs/superpowers/specs/2026-12-08-activity-log-design.md`, `docs/superpowers/plans/2026-12-08-activity-log.md`

**Interfaces:**
- Produces:
  - table `activity_action(id INT UNSIGNED PK AI, kind TINYINT UNSIGNED, page VARCHAR(191), label VARCHAR(100) DEFAULT '', UNIQUE uq_action(kind,page,label))`
  - table `activity_log(id BIGINT UNSIGNED PK AI, user_type TINYINT UNSIGNED, user_id INT UNSIGNED, action_id INT UNSIGNED, ts DATETIME, KEY idx_user_ts(user_type,user_id,ts), KEY idx_ts(ts))`
  - Both tables use `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`.

- [ ] **Step 1:** Write both SQL files. Use the DDL from the spec §1 with the engine and charset above. Add a Thai header comment saying what the tables are and naming the rollback file. The down file contains `DROP TABLE IF EXISTS activity_log;`, `DROP TABLE IF EXISTS activity_action;` and `DELETE FROM schema_migrations WHERE version = '004_activity_log.sql';`.
- [ ] **Step 2:** Confirm the backup `backups/db-20261208-before-activity-log/gap_dev1163.sql` exists and ends with `-- Dump completed`.
- [ ] **Step 3:** Run `npm run migrate`, then `npm run migrate:status`. Expected: `004_activity_log.sql` is listed as applied.
- [ ] **Step 4: Check that rollback works.**
  1. Run the down file:

     ```
     mysql -uroot gap_dev1163 < SQL/rollback/004_activity_log.down.sql
     ```
  2. Run `npm run migrate:status`. Expected: 004 is pending.
  3. Run `npm run migrate` again. Expected: 004 is applied, and `SHOW TABLES LIKE 'activity%'` returns 2 rows.
- [ ] **Step 5:** Commit the two SQL files with the spec and plan: `feat(db): activity_log tables with rollback script`

### Task 2: Server core (pure logic, tested)

**Files:**
- Create: `server/core/activityLog.js`
- Test: `test/activity/server.test.js`

**Interfaces:**
- Produces (CommonJS exports):
  - `USER_TYPE = { doctor: 1, farmer: 2, admin: 3 }`
  - `resolveUser(session, app) -> { user_type, user_id } | null`
  - `sanitizeEvents(body, now = Date.now()) -> Array<{ kind, page, label, ts: Date }>`
    - Accepts only `body.events` that is an array.
    - Keeps the first 50 events.
    - Drops any event whose `k` is not 1 or 2, or whose `p` is not a non-empty string.
    - Cuts `p` to 191 characters and `l` to 100. A missing `l` becomes `''`.
    - Clamps `t` (epoch ms) into [now − 3600000, now]. A non-number `t` becomes `now`.
  - `createActionCache(query) -> { getActionId(kind, page, label): Promise<number> }`
    - `query(sql, params)` is `pool.executeQuery`.
    - Keeps a Map keyed by `` `${kind}\t${page}\t${label}` ``, capped at 5,000 entries, cleared when full.
  - `saveEvents(query, cache, user, events) -> Promise<void>`
    - Inserts all events into `activity_log` with one multi-row `INSERT`.
    - Does nothing for an empty list.
  - `purgeOld(query, days = 90, chunk = 5000) -> Promise<number>`
    - Loops `DELETE FROM activity_log WHERE ts < NOW() - INTERVAL ? DAY LIMIT ?` until `affectedRows < chunk`.
    - Returns the total number of deleted rows.

- [ ] **Step 1: Write the failing tests.** Use `node:test` and `node:assert/strict`. The fake `query` records each `[sql, params]` and returns scripted results.
  - `resolveUser picks identity by app`:
    - For `session = { user_id: 7, account_type: 1, admin_id: 3, role_primary: 'admin' }`, `'doctor'` gives `{user_type:1,user_id:7}` and `'admin'` gives `{user_type:3,user_id:3}`.
    - `'farmer'` gives `null`.
  - `resolveUser returns null without matching session`: `resolveUser(undefined,'admin')`, `resolveUser({}, 'doctor')` and `resolveUser({user_id:5,account_type:2}, 'x')` all return `null`.
  - `sanitizeEvents caps, trims and clamps`, given 60 events:
    - 50 are returned.
    - `{k:3,...}` and `{k:2,p:''}` are dropped.
    - A `p` of 300 characters comes back with length 191.
    - With `now=1_000_000_000`, `t: now+5000` gives `ts.getTime() === now` and `t: 0` gives `now - 3600000`.
    - A non-array `body.events` gives `[]`.
  - `getActionId reuses id on duplicate`:
    - The fake returns `{ insertId: 42 }`. Two calls with the same key give 42 both times, with only one `query` call.
    - The SQL contains `ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`.
  - `saveEvents builds one multi-row insert`:
    - Three events give one `INSERT INTO activity_log` call with 3 `(?,?,?,?)` groups and params `[3, 9, 42, ts, ...]`.
    - Zero events give no call.
  - `purgeOld loops until a short chunk`: the fake returns `affectedRows` 5000, then 5000, then 12. The result is 10012 after 3 calls, and the params are `[90, 5000]`.
- [ ] **Step 2:** Run `node --test test/activity/server.test.js`. Expected: FAIL (`Cannot find module '../../server/core/activityLog'`).
- [ ] **Step 3:** Implement `server/core/activityLog.js` with the exports above.
- [ ] **Step 4:** Run `node --test test/activity/server.test.js`. Expected: all pass.
- [ ] **Step 5:** Commit: `feat(server): activity log core — session identity, sanitising, action cache`

### Task 3: Routes, middleware skip, nightly purge

**Files:**
- Create: `server/apiActivity.js`
- Modify: `server/configExpress.js`. Add `const apiActivity = require('./apiActivity')` near line 35 and `apiActivity(app, Pool)` next to `apiPump(app, Pool)` at line 335.
- Modify: `server/middleware/userAccessLogs.js`. Its first line in the returned function becomes `if (req.path === '/api/activity') return next()`.
- Modify: `server/core/corn.js`. Add `cron.schedule("0 3 * * *", ...)`, which calls `purgeOld(connectionPool.executeQuery.bind(connectionPool))` and logs the count. Catch and log errors.
- Test: `test/activity/route.test.js`

**Interfaces:**
- Consumes: everything from Task 2.
- Produces:
  - `module.exports = function apiActivity(app, pool)`, which registers `POST /api/activity`.
  - `module.exports.handler = (pool) => async (req, res) => {}`, exported for tests.
  - The handler calls `res.status(204).end()` first. Then, if `resolveUser(req.session, req.body?.app)` gives a user, it runs `saveEvents` without blocking and logs any error with `console.error('[activity]', err)`.

- [ ] **Step 1: Write the failing tests.**
  - `handler answers 204 and saves for a matching session`: the fake `res` records the status, and the fake pool records the queries. After `await new Promise(setImmediate)`, an `activity_log` insert has happened.
  - `handler answers 204 and saves nothing without session`.
  - `access middleware skips /api/activity`: call `UserAccessLogsGAP(fakePool)` with `req.path='/api/activity'` and a session with `user_id`. `next` is called and the pool gets no query.
- [ ] **Step 2:** Run `node --test test/activity/route.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement `apiActivity.js` and the three edits. Body size is already handled by the existing `express.json` at `configExpress.js:168`.
- [ ] **Step 4:** Run `node --test test/activity/`. Expected: all pass.
- [ ] **Step 5:** Start the server with `npm run server-dev`. Expected: it starts with no new errors.
- [ ] **Step 6:** Commit: `feat(server): POST /api/activity and nightly 90-day purge`

### Task 4: Browser module and wiring in the three apps

**Files:**
- Create: `app/src/assets/js/activityLog.js` (ES module)
- Modify:
  - `app/src/web/admin/src/main.js`: in its first `useEffect`, add `startActivityLog('admin')`.
  - `app/src/web/doctor/src/main.js`: same, with `'doctor'`.
  - `app/src/web/farmer/index.js`: call `startActivityLog('farmer')` before `createRoot`.
- Test: `test/activity/client.test.js`

**Interfaces:**
- Produces (named exports):
  - `normalizePath(pathname, basename = '') -> string`
    - Strips `basename`.
    - Replaces every segment that is all digits, a UUID, or longer than 20 characters of `[A-Za-z0-9_-]` with `:id`.
    - Drops any trailing `/`, except for the root.
  - `findTarget(el) -> Element | null`
    - Calls `el.closest(...)` with the selector from spec §2.
    - Returns `null` if the result is null, or if `el.closest('[data-log-ignore]')` is truthy.
  - `labelOf(el) -> string`
    - Takes, in order: `data-log`, `aria-label`, `title`, `innerText`/`textContent`, then the `alt` of the first `img`.
    - Collapses whitespace and cuts to 60 characters.
    - Falls back to `el.tagName.toLowerCase()`.
    - Never reads `value`.
  - `createQueue({ send, now = Date.now, flushSize = 20 }) -> { push(k, p, l), flush(useBeacon), size() }`
    - `push` drops an event with the same `k|p|l` within 1000 ms of the last one.
    - `flush` calls `send(events, useBeacon)` and clears the queue. It never throws, even when `send` throws.
  - `startActivityLog(app) -> void`
    - Runs only once. Does nothing when `typeof window === 'undefined'`.
    - Wires the capture click listener, the `pushState`/`replaceState` wrappers, `popstate`, `setInterval(flush, 10000)` and `visibilitychange` to `flush(true)`.
    - `send` posts `{ app, events: [{k,p,l,t}] }` as JSON. It uses `navigator.sendBeacon('/api/activity', new Blob([json], {type:'application/json'}))` when `useBeacon` is true, and `fetch(..., {method:'POST', credentials:'include', keepalive:true})` otherwise. Both are prefixed with `env.subpath_server` exactly as `clientMo` does. Check `app/src/assets/js/moduleClient` for how the base path is built.

- [ ] **Step 1: Write the failing tests.** Use minimal fake elements: objects with `closest`, `getAttribute`, `textContent` and `tagName`.
  - `normalizePath`:
    - `'/greenhouse/123/form'` gives `'/greenhouse/:id/form'`.
    - A UUID segment gives `:id`.
    - With basename `'/gap'`, `'/gap/report/'` gives `'/report'`, and `'/'` stays `'/'`.
  - `findTarget ignores text inputs and data-log-ignore`:
    - A fake whose `closest(selector)` returns null gives `null`.
    - A fake inside `[data-log-ignore]` gives `null`.
    - The selector string does not contain `input[type=text]` or `textarea`.
  - `labelOf trims and caps at 60`:
    - `data-log="save-plot"` wins over text.
    - A text of 200 characters with newlines comes back as 60 characters with no `\n`.
    - An element with no attributes or text gives its `tagName` in lower case.
    - A fake with a `value` getter that throws does not throw.
  - `createQueue`:
    - Two identical pushes 500 ms apart leave 1 event, and a third at 1600 ms makes 2.
    - The 20th push triggers `send`.
    - `flush` with a `send` that throws does not throw, and the queue ends up empty.
- [ ] **Step 2:** Run `node --test test/activity/client.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement the module and the three wiring edits.
- [ ] **Step 4:** Run `node --test test/activity/`. Expected: all pass.
- [ ] **Step 5:** Run `npm run build`. Expected: all three apps build with no new errors or warnings from `activityLog.js`.
- [ ] **Step 6:** Commit: `feat(web): record clicks and page changes in all three apps`

### Task 5: Admin timeline (API + dialog)

**Files:**
- Modify: `server/apiAdmin.js`. Add `app.post('/api/admin/activity/get', ...)` right after the `/api/admin/user-access-logs` route (ends near line 3910). Copy that route's auth block exactly: `req.session.user_username/password`, then `apifunc.auth(con, username, password, res, "admin")`.
- Modify: `app/src/web/admin/src/page/report/user-access-logs/logs.jsx`. Clicking a user row opens the timeline dialog. Add "admin" (value 3) to the user-type selector.
- Create: `app/src/web/admin/src/page/report/user-access-logs/ActivityTimeline.jsx`
- Test: `test/activity/server.test.js` (add a test)

**Interfaces:**
- Consumes: the tables from Task 1, and `USER_TYPE` from Task 2.
- Produces:
  - `queryTimeline(query, { user_type, user_id, st, et, page = 0 }) -> Promise<rows>`, added to `server/core/activityLog.js`.
    - Selects `l.ts, a.kind, a.page, a.label` from `activity_log l JOIN activity_action a ON a.id = l.action_id`.
    - Filters on `l.user_type = ? AND l.user_id = ? AND l.ts BETWEEN ? AND ?`.
    - Orders by `l.ts DESC, l.id DESC` with `LIMIT 200 OFFSET page*200`.
  - The route responds `{ status: 'success', rows, hasMore: rows.length === 200 }`.
  - For `user_type = 3`, the access-logs route maps to the `admin u` table with `u.id` and `u.fullname_admin`, and filters on station with `u.station_admin`. This mirrors the existing doctor and farmer cases at `apiAdmin.js:3825-3843`.

- [ ] **Step 1: Write the failing test** `queryTimeline pages by 200`. With `page: 2`, the params end with `[..., 200, 400]` and the SQL contains `ORDER BY l.ts DESC`.
- [ ] **Step 2:** Run `node --test test/activity/server.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement `queryTimeline`, the route, and the admin branch in the access-logs route.
- [ ] **Step 4:** Run `node --test test/activity/`. Expected: all pass.
- [ ] **Step 5:** Build `ActivityTimeline.jsx` from the dialog and table components `logs.jsx` already uses.
  - Props: `{ open, onClose, userType, userId, fullname, st, et }`.
  - Each row shows the Thai date and time, `เปิดหน้า`/`คลิก`, and the page or label.
  - It has a `โหลดเพิ่ม` button while `hasMore`, and shows `ยังไม่มีข้อมูล` when empty.
- [ ] **Step 6:** Commit: `feat(admin): per-user activity timeline in the access-logs report`

### Task 6: End-to-end check

- [ ] **Step 1:** With MariaDB running, run `npm run server-dev` and open the doctor app.
  1. Sign in.
  2. Visit two pages and click three buttons.
  3. Wait 10 s.
- [ ] **Step 2:** Run `SELECT a.kind, a.page, a.label, l.ts FROM activity_log l JOIN activity_action a ON a.id = l.action_id ORDER BY l.id DESC LIMIT 10`. Expected: the pages and clicks just made, with no form values.
- [ ] **Step 3:** In the admin app, open the access-logs report and click that doctor. Expected: the same events show in the timeline, newest first.
- [ ] **Step 4:** Run `SELECT COUNT(*) FROM user_access_logs` before and after 1 minute on one page with no clicks. Expected: the count does not grow because of `/api/activity`.
- [ ] **Step 5:** Fix anything found, run `node --test test/activity/`, and commit.
