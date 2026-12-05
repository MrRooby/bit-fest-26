-- Podzbiór schematu MariaDB z db/schema.sql dla testów modułu asystenta.

CREATE TABLE IF NOT EXISTS users (
    id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    username      VARCHAR(50)  NOT NULL,
    email         VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    points        INT UNSIGNED NOT NULL DEFAULT 0,
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_users_username (username),
    UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS components (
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

CREATE TABLE IF NOT EXISTS devices (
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

CREATE TABLE IF NOT EXISTS device_trade_names (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    device_id  BIGINT UNSIGNED NOT NULL,
    trade_name VARCHAR(255) NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at DATETIME NULL,
    UNIQUE KEY uq_trade_names (device_id, trade_name),
    KEY ix_trade_names_name (trade_name),
    CONSTRAINT fk_trade_names_device FOREIGN KEY (device_id) REFERENCES devices (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS device_components (
    device_id    BIGINT UNSIGNED NOT NULL,
    component_id BIGINT UNSIGNED NOT NULL,
    quantity     INT UNSIGNED NOT NULL DEFAULT 1,
    updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at   DATETIME NULL,
    PRIMARY KEY (device_id, component_id),
    CONSTRAINT fk_dc_device FOREIGN KEY (device_id) REFERENCES devices (id) ON DELETE CASCADE,
    CONSTRAINT fk_dc_component FOREIGN KEY (component_id) REFERENCES components (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS instructions (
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

CREATE TABLE IF NOT EXISTS instruction_components (
    instruction_id BIGINT UNSIGNED NOT NULL,
    component_id   BIGINT UNSIGNED NOT NULL,
    quantity       INT UNSIGNED NOT NULL DEFAULT 1,
    updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at     DATETIME NULL,
    PRIMARY KEY (instruction_id, component_id),
    CONSTRAINT fk_ic_instruction FOREIGN KEY (instruction_id) REFERENCES instructions (id) ON DELETE CASCADE,
    CONSTRAINT fk_ic_component FOREIGN KEY (component_id) REFERENCES components (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inventory_items (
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

CREATE TABLE IF NOT EXISTS listings (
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
