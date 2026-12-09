# SQL/archive — ไฟล์เก่า ไม่ได้ใช้แล้ว

ย้ายมาเมื่อ 2026-12-08 ไม่มีโค้ด สคริปต์ หรือไฟล์ deploy ไหนอ้างถึงไฟล์เหล่านี้
โครงสร้างฐานข้อมูลปัจจุบันอยู่ที่ `SQL/migrations/` (รันด้วย `npm run migrate`)

**ห้ามรันไฟล์ในนี้กับฐานข้อมูลจริง** หลายไฟล์เขียนไว้สำหรับฐานข้อมูลเก่าชื่อ `line_chat_gap` และบางไฟล์ลบข้อมูล:

- `StationList.sql` — `DROP TABLE station_list`
- `message_subject.sql` — `DROP TABLE message_user`
- `reset form check by doctor.sql` — ลบผลตรวจของหมอทั้งหมด (`DELETE FROM success_detail; DELETE FROM report_detail; ...`)

| กลุ่ม | ไฟล์ |
|---|---|
| มีใน migration แล้ว | `main/Structure Database.sql`, `gap_dev1163.sql`, `ALTER TABLE.sql`, `migration_add_notified_unrecorded.sql`, `log_data.sql`, `log_group.sql` |
| สร้างตารางแบบเก่า (2023–2024) | `table *.sql`, `TABLE *.sql`, `StationList.sql`, `Source_list.sql`, `factor.sql`, `message_subject.sql`, `history_editprofile.sql`, `รายการชื่อพืช.sql`, `sql_database.sql` |
| dump เก่าปี 2023 | `Dump20230505/` |
| query ที่เขียนลองไว้ | `SELECT *.sql`, `Select out Table.sql`, `JSON_SQL.sql`, `TIME.sql`, `search_sensor_pump.sql` |
| ข้อมูลทดสอบ | `INSERT farmer.sql`, `Insert FormPlant.sql`, `TestInsertFm.sql`, `INSERT success_detail.sql` |

ถ้าไม่มีใครต้องการแล้ว ลบทั้งโฟลเดอร์ได้ ไฟล์ทั้งหมดยังอยู่ในประวัติ git
