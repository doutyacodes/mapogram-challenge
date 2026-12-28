-- Admin panel (/admin): who added a challenge, QR codes, and admin logins.
-- Additive only: one new nullable column and two new tables. Run once.

ALTER TABLE `challenges`
  ADD COLUMN `created_by` int NULL DEFAULT NULL,
  ADD CONSTRAINT `fk_challenges_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS `challenge_qr_codes` (
  `challenge_id` int NOT NULL,
  `code` varchar(64) NOT NULL,
  `created_by` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`challenge_id`),
  CONSTRAINT `fk_challenge_qr_codes_challenge` FOREIGN KEY (`challenge_id`) REFERENCES `challenges` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_challenge_qr_codes_user` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS `admin_logins` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `email` varchar(190) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `failed_attempts` int NOT NULL DEFAULT 0,
  `locked_until` datetime DEFAULT NULL,
  `last_login_at` datetime DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `admin_logins_user_id_unique` (`user_id`),
  UNIQUE KEY `admin_logins_email_unique` (`email`),
  CONSTRAINT `fk_admin_logins_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
);
