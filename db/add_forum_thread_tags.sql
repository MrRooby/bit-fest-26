-- Tagi wątków forum (`forum_thread_tags`) oraz dogenerowanie tagów do istniejących wątków.
-- Idempotentna migracja do uruchomienia jednorazowo (lub ponownie) na lokalnej bazie `electroaware`.

CREATE TABLE IF NOT EXISTS forum_thread_tags (
    id        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    thread_id BIGINT UNSIGNED NOT NULL,
    tag       VARCHAR(40) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    UNIQUE KEY uq_thread_tags (thread_id, tag),
    KEY ix_thread_tags_tag (tag),
    CONSTRAINT fk_thread_tags_thread FOREIGN KEY (thread_id) REFERENCES forum_threads (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1. Tagi ze skryptu seed_users.sql dla znanych wątków startowych (po tytule, niezależnie od ID).
INSERT IGNORE INTO forum_thread_tags (thread_id, tag)
SELECT t.id, v.tag
FROM forum_threads t
JOIN (
    SELECT 'Jak bezpiecznie wylutować układy QFN?' AS title, 'lutowanie' AS tag
    UNION ALL SELECT 'Jak bezpiecznie wylutować układy QFN?', 'odzysk'
    UNION ALL SELECT 'Jak bezpiecznie wylutować układy QFN?', 'hot-air'
    UNION ALL SELECT 'Wzmacniacz z TDA2030A z głośników komputerowych', 'diy'
    UNION ALL SELECT 'Wzmacniacz z TDA2030A z głośników komputerowych', 'wzmacniacz'
    UNION ALL SELECT 'Wzmacniacz z TDA2030A z głośników komputerowych', 'zasilacz'
    UNION ALL SELECT 'Wzmacniacz z TDA2030A z głośników komputerowych', 'odzysk'
) v ON v.title = t.title;

-- 2. Dla ewentualnych innych istniejących wątków bez żadnego tagu: automatyczne dopasowanie
-- z tytułu i treści pierwszego posta (zgodne ze schematem z backendu: małe litery, `-`, max 5 tagów).
DROP TEMPORARY TABLE IF EXISTS _untagged_forum_threads;
CREATE TEMPORARY TABLE _untagged_forum_threads AS
SELECT
    t.id AS thread_id,
    LOWER(CONCAT(
        t.title,
        ' ',
        COALESCE(
            (SELECT p.content FROM forum_posts p WHERE p.thread_id = t.id ORDER BY p.created_at, p.id LIMIT 1),
            ''
        )
    )) AS search_text
FROM forum_threads t
WHERE NOT EXISTS (
    SELECT 1 FROM forum_thread_tags g WHERE g.thread_id = t.id
);

INSERT IGNORE INTO forum_thread_tags (thread_id, tag)
SELECT ranked.thread_id, ranked.tag
FROM (
    SELECT
        matched.thread_id,
        matched.tag,
        ROW_NUMBER() OVER (PARTITION BY matched.thread_id ORDER BY matched.prio, matched.tag) AS rn
    FROM (
        SELECT u.thread_id, 'lutowanie' AS tag, 1 AS prio FROM _untagged_forum_threads u
        WHERE u.search_text REGEXP 'lutow|wylut|qfn|bga|smd|topnik|cyna'
        UNION ALL
        SELECT u.thread_id, 'hot-air', 2 FROM _untagged_forum_threads u
        WHERE u.search_text REGEXP 'hot[- ]air|grzałk|grzalk|podgrzew'
        UNION ALL
        SELECT u.thread_id, 'odzysk', 3 FROM _untagged_forum_threads u
        WHERE u.search_text REGEXP 'odzysk|wylut|demont|rozbi[oó]r|z odzysku'
        UNION ALL
        SELECT u.thread_id, 'wzmacniacz', 4 FROM _untagged_forum_threads u
        WHERE u.search_text REGEXP 'wzmacn|tda20|audio|głośnik|glosnik'
        UNION ALL
        SELECT u.thread_id, 'zasilacz', 5 FROM _untagged_forum_threads u
        WHERE u.search_text REGEXP 'zasil|przetworn|bateri|akumulator|napi[eę]c'
        UNION ALL
        SELECT u.thread_id, 'diy', 6 FROM _untagged_forum_threads u
        WHERE u.search_text REGEXP 'diy|schemat|projekt|zbudow|przer[oó]b'
        UNION ALL
        SELECT u.thread_id, 'mikrokontroler', 7 FROM _untagged_forum_threads u
        WHERE u.search_text REGEXP 'esp32|stm32|rp2040|arduino|atmega|mikrokontroler'
        UNION ALL
        SELECT u.thread_id, 'naprawa', 8 FROM _untagged_forum_threads u
        WHERE u.search_text REGEXP 'napraw|usterk|uszkodz|diagnoz|nie działa|nie dziala'
        UNION ALL
        SELECT u.thread_id, 'sieci', 9 FROM _untagged_forum_threads u
        WHERE u.search_text REGEXP 'router|wi-fi|wifi|switch|modem|ethernet'
    ) matched
) ranked
WHERE ranked.rn <= 5;

-- Domyślny tag `elektronika` dla wątków bez tagu, które nie pasowały do żadnej reguły słów kluczowych.
INSERT IGNORE INTO forum_thread_tags (thread_id, tag)
SELECT u.thread_id, 'elektronika'
FROM _untagged_forum_threads u
WHERE NOT EXISTS (
    SELECT 1 FROM forum_thread_tags g WHERE g.thread_id = u.thread_id
);

DROP TEMPORARY TABLE IF EXISTS _untagged_forum_threads;
