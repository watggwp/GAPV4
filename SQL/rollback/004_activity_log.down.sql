-- ถอยกลับ SQL/migrations/004_activity_log.sql (ลบตาราง log การคลิกทั้งหมด ข้อมูล log จะหายไป)
-- ไฟล์นี้อยู่นอก SQL/migrations โดยตั้งใจ เพราะ scripts/migrate.js รันทุกไฟล์ในโฟลเดอร์นั้น
-- วิธีใช้: mysql -u <user> -p <database> < SQL/rollback/004_activity_log.down.sql

DROP TABLE IF EXISTS `activity_log`;
DROP TABLE IF EXISTS `activity_action`;
DELETE FROM `schema_migrations` WHERE `version` = '004_activity_log.sql';
