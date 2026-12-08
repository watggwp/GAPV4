# บันทึกการคลิกและการเปลี่ยนหน้าของ user (Activity log)

วันที่ 2026-12-08 · สถานะ: รออนุมัติ

## ทำไม

admin อยากเปิดดูได้ว่า **user คนหนึ่งทำอะไรไปบ้าง** เช่น ไปหน้าไหน กดปุ่มอะไร เมื่อไหร่ ไว้ย้อนดูเป็นรายคน
ตอนนี้ `user_access_logs` รู้แค่ว่า user เข้ามาวินาทีไหน แต่ไม่รู้ว่าทำอะไร

## เป้าหมาย

- บันทึกการคลิกบนสิ่งที่กดได้ และการเปลี่ยนหน้า ในทั้ง 3 เว็บ (admin, หมอ, เกษตรกร)
- admin เปิดดูไทม์ไลน์ของ user แต่ละคนได้จากหน้ารายงานเดิม
- เก็บย้อนหลัง 90 วัน แล้วลบอัตโนมัติ ขนาดตารางคงที่
- ถอยกลับได้หมดทั้งโค้ดและ SQL

## ไม่ทำ

- ไม่ทำสถิติภาพรวม เช่น ปุ่มไหนคนกดเยอะ
- ไม่อัดวิดีโอหน้าจอ และไม่เก็บตำแหน่งเมาส์
- ไม่แก้ `user_access_logs` และหน้ารายงานเดิมยังทำงานเหมือนเดิม

## สิ่งที่ถือว่าล้มเหลว แม้ระบบจะทำงานได้

- **เก็บข้อมูลส่วนตัว:** เก็บค่าที่ user พิมพ์ในช่องกรอก รหัสผ่าน หรือเบอร์โทรลงใน log
- **ทำให้แอปช้าหรือพัง:** ถ้าส่ง log ไม่สำเร็จ แอปต้องทำงานต่อได้ปกติ และ API อื่นต้องไม่ช้าลง
- **ตารางโตไม่หยุด**

## ข้อจำกัด

- **ฐานข้อมูล:** dev ใช้ MariaDB 10.4 ส่วน prod/UAT ใช้ MySQL 8.0 ดังนั้น SQL ต้องรันได้ทั้งสองแบบ
- **migration:** `scripts/migrate.js` รันทุกไฟล์ที่ชื่อตรงกับ `^\d+_.+\.sql$` ในโฟลเดอร์ `SQL/migrations` ไฟล์ถอยกลับจึงห้ามอยู่ในโฟลเดอร์นี้ ไม่งั้นจะถูกรันเป็น migration ไปด้วย
- **session:**
  - หมอ: `user_id` + `account_type=1`
  - เกษตรกร: `user_id` + `account_type=2`
  - admin: `admin_id` + `role_primary='admin'` ซึ่งไม่มีใน `account_type` จึงใช้เลข 3 ในตารางใหม่ และไม่ผูก FK กับ `account_type`
- **ฝั่งหน้าเว็บ:** ทั้ง 3 แอปใช้ `react-router` v7 (`BrowserRouter`) และเรียก API ผ่าน `clientMo` (axios)

## วิธีที่พิจารณา

| ทาง | สรุป | ผล |
|---|---|---|
| **ก. ดักคลิกที่หน้าเว็บ ส่งเป็นชุดมาเก็บใน DB ของเรา** | ตัวดักตัวเดียวต่อแอป ได้ทั้งคลิกและหน้า ใช้ DB, cron และหน้า admin ที่มีอยู่แล้ว | **เลือกทางนี้** (user เลือก) |
| ข. บันทึกที่ server อย่างเดียว | ไม่ต้องแตะหน้าเว็บ แต่ไม่รู้คลิกหรือหน้าที่ไม่ได้เรียก API | ตัดทิ้ง เพราะไม่ตรงความต้องการ |
| ค. ใช้ PostHog/Matomo | มีวิดีโอย้อนหลัง แต่ต้องดูแลเซิร์ฟเวอร์เพิ่ม และ admin ต้องไปดูอีกระบบ | ตัดทิ้ง เพราะเกินจำเป็น |

## การออกแบบ

### 1. ตาราง (`SQL/migrations/004_activity_log.sql`)

```sql
CREATE TABLE IF NOT EXISTS activity_action (
  id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  kind    TINYINT UNSIGNED NOT NULL,          -- 1 = เปิดหน้า, 2 = คลิก
  page    VARCHAR(191) NOT NULL,              -- path ที่แทนตัวเลขด้วย :id แล้ว
  label   VARCHAR(100) NOT NULL DEFAULT '',   -- ชื่อสิ่งที่คลิก (ว่างถ้าเป็นการเปิดหน้า)
  PRIMARY KEY (id),
  UNIQUE KEY uq_action (kind, page, label)
);
CREATE TABLE IF NOT EXISTS activity_log (
  id        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_type TINYINT UNSIGNED NOT NULL,        -- 1 หมอ, 2 เกษตรกร, 3 admin
  user_id   INT UNSIGNED NOT NULL,
  action_id INT UNSIGNED NOT NULL,
  ts        DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_user_ts (user_type, user_id, ts),
  KEY idx_ts (ts)
);
```

- ข้อความ เช่น path และชื่อปุ่ม เก็บครั้งเดียวใน `activity_action` ส่วน `activity_log` เก็บแค่ตัวเลข ราว 60–80 byte ต่อแถวรวม index
- **ประมาณขนาด:** 100 คน × 200 event/วัน × 90 วัน ≈ 110–150 MB

ไฟล์ถอยกลับอยู่ที่ `SQL/rollback/004_activity_log.down.sql` คือ `DROP TABLE activity_log, activity_action` และ `DELETE FROM schema_migrations WHERE version = '004_activity_log.sql'`

### 2. ตัวดักฝั่งหน้าเว็บ (`app/src/assets/js/activityLog.js`)

ใช้ไฟล์เดียวร่วมกันทั้ง 3 แอป และเรียก `startActivityLog()` ครั้งเดียวในไฟล์เริ่มต้นของแต่ละแอป

- **คลิก:**
  - ดัก `click` ที่ `document` แบบ capture แล้วหา element ที่ใกล้ที่สุดในกลุ่ม `button, a, [role=button|menuitem|tab|option|switch], input[type=checkbox|radio|submit|button], select, summary, [data-log]`
  - ถ้าไม่เจอ ไม่บันทึก
- **ชื่อที่บันทึก** เลือกตามลำดับ:
  1. `data-log`
  2. `aria-label`
  3. `title`
  4. ข้อความบนปุ่ม (ตัดช่องว่าง ไม่เกิน 60 ตัวอักษร)
  5. `alt` ของรูปข้างใน
  6. ชื่อ tag

  ห้ามอ่าน `value` ของช่องกรอก ถ้ามี `[data-log-ignore]` อยู่ข้างบน ให้ข้ามทั้งกิ่ง
- **เปลี่ยนหน้า:**
  - ตรวจตอน `pushState`/`replaceState` (ห่อฟังก์ชันเดิม) ตอน `popstate` และตอนเริ่ม
  - บันทึกเมื่อ path เปลี่ยนจริง
- **path:** ตัด basename ออก แล้วแทนส่วนที่เป็นตัวเลขหรือ id ยาวด้วย `:id` เพื่อไม่ให้ `activity_action` บวม
- **ตัดซ้ำ:** คลิกเดิมบนหน้าเดิมภายใน 1 วินาที นับครั้งเดียว
- **ส่ง:**
  - เก็บในคิว ส่งทุก 10 วินาที หรือเมื่อครบ 20 รายการ ผ่าน `POST /api/activity`
  - เมื่อหน้าถูกซ่อนหรือปิด ส่งด้วย `navigator.sendBeacon`
  - ถ้าส่งไม่สำเร็จ ทิ้งชุดนั้นไป ไม่ retry ซ้ำไม่จบ และต้องไม่โยน error เข้าแอป
- **เวลา:** ใช้เวลาที่เกิด event จริงจากฝั่ง client แต่ server ปรับให้อยู่ในช่วง [ตอนนี้ − 1 ชม., ตอนนี้]

### 3. Server

**`POST /api/activity`** (`server/apiActivity.js`):
- ระบุตัว user จาก session เท่านั้น ไม่เชื่อ user ที่ client ส่งมา ถ้าไม่มี session ตอบ 204 และไม่เก็บ
- รับไม่เกิน 50 รายการต่อครั้ง ตัด `page`/`label` ให้ไม่เกินขนาดคอลัมน์
- หา `action_id` จาก cache ในหน่วยความจำ (Map) ถ้าไม่เจอ `INSERT ... ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)` แล้ว insert ลง `activity_log` แบบหลายแถวในคำสั่งเดียว
- ตอบ 204 ทันที โดยไม่รอเขียน DB
- ให้ middleware `server/middleware/userAccessLogs.js` ข้าม path `/api/activity` เพราะถ้าไม่ข้าม การส่ง log ทุก 10 วินาทีจะไปเพิ่มแถวใน `user_access_logs` ทำให้ "จำนวนครั้งที่เข้า" ในหน้ารายงานเดิมพองขึ้น (แก้โค้ดเดิมจุดเดียว 1 บรรทัด)

**ดึงไทม์ไลน์:** `POST /api/admin/activity/get` (ใน `server/apiAdmin.js` ใช้สิทธิ์ admin แบบเดียวกับ route ข้างเคียง)
- รับ `user_type`, `user_id`, `st`, `et`, `page`
- คืนรายการเรียงจากใหม่ไปเก่า ครั้งละ 200 แถว

**ลบของเก่า:** ใน `server/core/corn.js` ทุกวัน 03:00 วนลบ `ts < NOW() - INTERVAL 90 DAY` ทีละ 5,000 แถวจนหมด

### 4. หน้า admin

ในหน้า `web/admin/src/page/report/user-access-logs/logs.jsx`:
- กดแถวของ user แล้วเปิดหน้าต่างไทม์ไลน์ที่ใช้ช่วงวันที่เดียวกับที่กรองอยู่ มีปุ่ม "โหลดเพิ่ม" แต่ละบรรทัดแสดง:
  ```
  25 พ.ย. 15:08:19   เปิดหน้า   /greenhouse/:id/form
  25 พ.ย. 15:08:20   คลิก       บันทึก
  ```
- เพิ่ม "admin" ในตัวเลือกประเภท user ด้วย

## การถอยกลับ

1. `git revert` commit ของงานนี้
2. รัน `SQL/rollback/004_activity_log.down.sql`

ตารางเดิมและหน้าเดิมไม่ถูกแตะ ข้อมูล log ที่เก็บไปแล้วจะหายไปพร้อมตาราง

## ที่ผมตัดสินเอง (แก้ได้)

- ใช้ `user_type = 3` แทน admin
- ไม่ผูก FK เพื่อให้ insert เร็ว และไม่ติดเรื่องลบ user
- แทนตัวเลขใน path ด้วย `:id` ทำให้แยกไม่ได้ว่าเป็นโรงเรือนไหน แต่ประหยัดพื้นที่มาก
- ปุ่มที่ไม่มีข้อความ (ไอคอนล้วน) จะบันทึกเป็นชื่อ tag ไปก่อน แล้วเติม `data-log` ภายหลังเฉพาะจุดที่สำคัญ
- ไม่มีการจำกัดจำนวนคำขอต่อ user นอกจากเพดาน 50 รายการต่อครั้ง

## ที่ปล่อยให้คนสร้างตัดสินเอง

- หน้าตาของหน้าต่างไทม์ไลน์ ให้ใช้ component ที่หน้า admin ใช้อยู่แล้ว
- ชื่อ route และ key ใน JSON
