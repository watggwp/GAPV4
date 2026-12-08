-- บันทึกการคลิกและการเปลี่ยนหน้าของ user (admin / หมอ / เกษตรกร) เก็บ 90 วัน
-- activity_action เก็บข้อความ (หน้า + ชื่อปุ่ม) ครั้งเดียว, activity_log เก็บแค่ตัวเลข
-- kind: 1 = เปิดหน้า, 2 = คลิก   user_type: 1 = หมอ, 2 = เกษตรกร, 3 = admin
-- ถอยกลับ: SQL/rollback/004_activity_log.down.sql
-- spec: docs/superpowers/specs/2026-12-08-activity-log-design.md

CREATE TABLE IF NOT EXISTS `activity_action` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `kind` tinyint unsigned NOT NULL,
  `page` varchar(191) NOT NULL,
  `label` varchar(100) NOT NULL DEFAULT '',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_action` (`kind`, `page`, `label`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `activity_log` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_type` tinyint unsigned NOT NULL,
  `user_id` int unsigned NOT NULL,
  `action_id` int unsigned NOT NULL,
  `ts` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user_ts` (`user_type`, `user_id`, `ts`),
  KEY `idx_ts` (`ts`),
  KEY `idx_action` (`action_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
