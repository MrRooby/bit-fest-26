-- Zdjęcia profilowe użytkowników: typ `user` w `images.item_type` (item_id = users.id).
-- Jednorazowo na bazie postawionej przed tą zmianą; nowe bazy mają to już w schema.sql.
ALTER TABLE images
    MODIFY item_type ENUM('component', 'device', 'listing', 'instruction', 'user') NOT NULL;
