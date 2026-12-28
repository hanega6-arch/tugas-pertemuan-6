-- Jalankan sekali melalui phpMyAdmin pada database hosting.
CREATE TABLE IF NOT EXISTS project_state (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  payload LONGTEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO project_state (id, payload) VALUES (1, '{"projectName":"Proyek Sistem Informasi","projectStart":"2026-01-01","tasks":[]}');
