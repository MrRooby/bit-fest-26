-- Schemat bazy Elektroświadomość (MariaDB). Opis tabel: DB.md.
-- Wykonywany automatycznie przy pierwszym starcie kontenera (pusty wolumen).

SET NAMES utf8mb4;

CREATE TABLE users (
    id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    username      VARCHAR(50)  NOT NULL,
    email         VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    points        INT UNSIGNED NOT NULL DEFAULT 0,
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_users_username (username),
    UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE components (
    id                   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    part_number          VARCHAR(100)  NOT NULL,
    name                 VARCHAR(255)  NOT NULL,
    manufacturer         VARCHAR(255)  NULL,
    category             VARCHAR(100)  NULL,
    description          TEXT          NULL,
    manufacturer_doc_url VARCHAR(2048) NULL,
    alldatasheet_url     VARCHAR(2048) NULL,
    source               VARCHAR(50)   NOT NULL DEFAULT 'user',
    source_url           VARCHAR(2048) NULL,
    trust_points         INT UNSIGNED  NOT NULL DEFAULT 0,
    created_by           BIGINT UNSIGNED NOT NULL,
    created_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at           DATETIME NULL,
    KEY ix_components_part (part_number, manufacturer),
    KEY ix_components_updated (updated_at),
    CONSTRAINT fk_components_user FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE devices (
    id                   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    manufacturer         VARCHAR(255)  NOT NULL,
    model                VARCHAR(255)  NOT NULL,
    category             VARCHAR(100)  NULL,
    description          TEXT          NULL,
    manufacturer_doc_url VARCHAR(2048) NULL,
    trust_points         INT UNSIGNED  NOT NULL DEFAULT 0,
    created_by           BIGINT UNSIGNED NOT NULL,
    created_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at           DATETIME NULL,
    UNIQUE KEY uq_devices_model (manufacturer, model),
    KEY ix_devices_updated (updated_at),
    CONSTRAINT fk_devices_user FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE device_trade_names (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    device_id  BIGINT UNSIGNED NOT NULL,
    trade_name VARCHAR(255) NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at DATETIME NULL,
    UNIQUE KEY uq_trade_names (device_id, trade_name),
    KEY ix_trade_names_name (trade_name),
    CONSTRAINT fk_trade_names_device FOREIGN KEY (device_id) REFERENCES devices (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE device_eans (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    device_id  BIGINT UNSIGNED NOT NULL,
    ean        CHAR(13) NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at DATETIME NULL,
    UNIQUE KEY uq_device_eans (device_id, ean),
    KEY ix_device_eans_ean (ean),
    CONSTRAINT fk_eans_device FOREIGN KEY (device_id) REFERENCES devices (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE device_components (
    device_id    BIGINT UNSIGNED NOT NULL,
    component_id BIGINT UNSIGNED NOT NULL,
    quantity     INT UNSIGNED NOT NULL DEFAULT 1,
    updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at   DATETIME NULL,
    PRIMARY KEY (device_id, component_id),
    CONSTRAINT fk_dc_device FOREIGN KEY (device_id) REFERENCES devices (id) ON DELETE CASCADE,
    CONSTRAINT fk_dc_component FOREIGN KEY (component_id) REFERENCES components (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE instructions (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    title      VARCHAR(255) NOT NULL,
    content    MEDIUMTEXT   NOT NULL,
    author_id  BIGINT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at DATETIME NULL,
    KEY ix_instructions_updated (updated_at),
    CONSTRAINT fk_instructions_author FOREIGN KEY (author_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE instruction_components (
    instruction_id BIGINT UNSIGNED NOT NULL,
    component_id   BIGINT UNSIGNED NOT NULL,
    quantity       INT UNSIGNED NOT NULL DEFAULT 1,
    updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at     DATETIME NULL,
    PRIMARY KEY (instruction_id, component_id),
    CONSTRAINT fk_ic_instruction FOREIGN KEY (instruction_id) REFERENCES instructions (id) ON DELETE CASCADE,
    CONSTRAINT fk_ic_component FOREIGN KEY (component_id) REFERENCES components (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE inventory_items (
    id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id      BIGINT UNSIGNED NOT NULL,
    component_id BIGINT UNSIGNED NULL,
    device_id    BIGINT UNSIGNED NULL,
    quantity     INT UNSIGNED NOT NULL DEFAULT 1,
    is_public    BOOLEAN NOT NULL DEFAULT TRUE,
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_inventory_one_item CHECK ((component_id IS NULL) <> (device_id IS NULL)),
    CONSTRAINT fk_inventory_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_inventory_component FOREIGN KEY (component_id) REFERENCES components (id),
    CONSTRAINT fk_inventory_device FOREIGN KEY (device_id) REFERENCES devices (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE listings (
    id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id      BIGINT UNSIGNED NOT NULL,
    type         ENUM('give', 'seek', 'sell', 'trade') NOT NULL,
    title        VARCHAR(255) NOT NULL,
    description  TEXT NULL,
    component_id BIGINT UNSIGNED NULL,
    device_id    BIGINT UNSIGNED NULL,
    price        DECIMAL(10,2) NULL,
    latitude     DECIMAL(9,6) NULL,
    longitude    DECIMAL(9,6) NULL,
    is_active    BOOLEAN NOT NULL DEFAULT TRUE,
    trust_points INT UNSIGNED NOT NULL DEFAULT 0,
    sold_price   DECIMAL(10,2) NULL,
    buyer_id     BIGINT UNSIGNED NULL,
    sold_at      DATETIME NULL,
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY ix_listings_active_type (is_active, type),
    KEY ix_listings_location (latitude, longitude),
    KEY ix_listings_component_sold (component_id, sold_at),
    KEY ix_listings_device_sold (device_id, sold_at),
    CONSTRAINT fk_listings_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_listings_buyer FOREIGN KEY (buyer_id) REFERENCES users (id),
    CONSTRAINT fk_listings_component FOREIGN KEY (component_id) REFERENCES components (id),
    CONSTRAINT fk_listings_device FOREIGN KEY (device_id) REFERENCES devices (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE faults (
    id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    inventory_item_id BIGINT UNSIGNED NULL,
    listing_id        BIGINT UNSIGNED NULL,
    component_id      BIGINT UNSIGNED NULL,
    description       TEXT NOT NULL,
    created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_faults_one_owner CHECK ((inventory_item_id IS NULL) <> (listing_id IS NULL)),
    CONSTRAINT fk_faults_inventory FOREIGN KEY (inventory_item_id) REFERENCES inventory_items (id) ON DELETE CASCADE,
    CONSTRAINT fk_faults_listing FOREIGN KEY (listing_id) REFERENCES listings (id) ON DELETE CASCADE,
    CONSTRAINT fk_faults_component FOREIGN KEY (component_id) REFERENCES components (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE forum_threads (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    author_id  BIGINT UNSIGNED NOT NULL,
    title      VARCHAR(255) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_threads_author FOREIGN KEY (author_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE forum_posts (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    thread_id  BIGINT UNSIGNED NOT NULL,
    author_id  BIGINT UNSIGNED NOT NULL,
    content    TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_posts_thread FOREIGN KEY (thread_id) REFERENCES forum_threads (id) ON DELETE CASCADE,
    CONSTRAINT fk_posts_author FOREIGN KEY (author_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Swobodne tagi wątków (backend zapisuje je znormalizowane: małe litery, `-` zamiast spacji).
-- utf8mb4_bin, żeby np. „zrodlo” i „źródło” były różnymi tagami.
CREATE TABLE forum_thread_tags (
    id        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    thread_id BIGINT UNSIGNED NOT NULL,
    tag       VARCHAR(40) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    UNIQUE KEY uq_thread_tags (thread_id, tag),
    KEY ix_thread_tags_tag (tag),
    CONSTRAINT fk_thread_tags_thread FOREIGN KEY (thread_id) REFERENCES forum_threads (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE point_events (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id    BIGINT UNSIGNED NOT NULL,
    action     ENUM('instruction_added', 'component_added', 'device_added', 'doc_added',
                    'forum_post_added', 'listing_added', 'item_sold', 'item_bought') NOT NULL,
    ref_id     BIGINT UNSIGNED NULL,
    points     INT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY ix_point_events_user (user_id),
    CONSTRAINT fk_point_events_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE price_stats (
    id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    item_type    ENUM('component', 'device') NOT NULL,
    item_id      BIGINT UNSIGNED NOT NULL,
    period       ENUM('week', 'month', 'all') NOT NULL,
    median_price DECIMAL(10,2) NULL,
    sales_count  INT UNSIGNED NOT NULL DEFAULT 0,
    computed_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_price_stats (item_type, item_id, period)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE content_votes (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id    BIGINT UNSIGNED NOT NULL,
    item_type  ENUM('component', 'device', 'listing') NOT NULL,
    item_id    BIGINT UNSIGNED NOT NULL,
    weight     TINYINT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_content_votes (user_id, item_type, item_id),
    KEY ix_content_votes_item (item_type, item_id),
    CONSTRAINT fk_votes_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE images (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    item_type   ENUM('component', 'device', 'listing', 'instruction', 'user') NOT NULL,
    item_id     BIGINT UNSIGNED NOT NULL,
    data        MEDIUMBLOB NOT NULL,
    mime_type   VARCHAR(50) NOT NULL,
    source_url  VARCHAR(2048) NULL,
    author      VARCHAR(255) NULL,
    license     VARCHAR(100) NULL,
    uploaded_by BIGINT UNSIGNED NOT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at  DATETIME NULL,
    KEY ix_images_item (item_type, item_id),
    KEY ix_images_updated (updated_at),
    CONSTRAINT fk_images_user FOREIGN KEY (uploaded_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE messages (
    id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    listing_id   BIGINT UNSIGNED NOT NULL,
    sender_id    BIGINT UNSIGNED NOT NULL,
    recipient_id BIGINT UNSIGNED NOT NULL,
    body         TEXT NOT NULL,
    read_at      DATETIME NULL,
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY ix_messages_listing (listing_id, sender_id, recipient_id),
    KEY ix_messages_recipient (recipient_id, read_at),
    KEY ix_messages_sender (sender_id),
    CONSTRAINT chk_messages_not_self CHECK (sender_id <> recipient_id),
    CONSTRAINT fk_messages_listing FOREIGN KEY (listing_id) REFERENCES listings (id) ON DELETE CASCADE,
    CONSTRAINT fk_messages_sender FOREIGN KEY (sender_id) REFERENCES users (id),
    CONSTRAINT fk_messages_recipient FOREIGN KEY (recipient_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
