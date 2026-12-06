-- Jednorazowe sprzątanie bazy, na którą wgrano dawny seed_images.sql: usuwa zastępcze
-- karty „brak zdjęcia” urządzeń (PNG od użytkownika system, bez źródła).
-- Usunięcie miękkie (`deleted_at`), żeby zmiana trafiła też do paczek offline.
SET NAMES utf8mb4;
START TRANSACTION;
SET @sys = (SELECT id FROM users WHERE username = 'system');
UPDATE images
SET deleted_at = NOW()
WHERE item_type = 'device'
  AND uploaded_by = @sys
  AND source_url IS NULL
  AND mime_type = 'image/png'
  AND deleted_at IS NULL;
COMMIT;
