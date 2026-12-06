-- Syntetyczni użytkownicy z przykładową aktywnością (zapasy, ogłoszenia,
-- usterki, forum, głosy, punkty). Uruchamiane ręcznie po seed.sql i seed2.sql.
-- Hasło każdego użytkownika: haslo123 (bcrypt).

SET NAMES utf8mb4;
START TRANSACTION;

SET @pw = '$2b$12$OD7NTx8sJmIN1q1B1ffc4OxiZnWrO7t2q0u5jgPi7YIYWU6nVyNCS';

INSERT INTO users (username, email, password_hash) VALUES
('mrrooby',     'bartosz.faruga@example.com',      @pw),
('salaan',   'kinga.haratyk@example.com',       @pw),
('harry',   'kamil.haratyk@example.com',       @pw),
('samara_morgaan',   'konrad.woloszyn@example.com',     @pw),
('awrness',     'roman.czarny@example.com',        @pw),
('arcy_morderca',  'aleksander.polkowski@example.com', @pw);

SET @bf = (SELECT id FROM users WHERE username = 'mrrooby');
SET @ki = (SELECT id FROM users WHERE username = 'salaan');
SET @ka = (SELECT id FROM users WHERE username = 'harry');
SET @kw = (SELECT id FROM users WHERE username = 'samara_morgaan');
SET @rc = (SELECT id FROM users WHERE username = 'awrness');
SET @ap = (SELECT id FROM users WHERE username = 'arcy_morderca');

-- ---------------------------------------------------------------------------
-- Zapasy (inventory_items)
-- ---------------------------------------------------------------------------
INSERT INTO inventory_items (user_id, component_id, device_id, quantity, is_public)
SELECT u.id, c.id, d.id, x.qty, x.pub
FROM (
    SELECT 'mrrooby' un, NULL pn, 'Pinecil V2' dm, 1 qty, TRUE pub UNION ALL
    SELECT 'mrrooby', 'NE555', NULL, 10, TRUE UNION ALL
    SELECT 'mrrooby', 'LM317', NULL, 4, TRUE UNION ALL
    SELECT 'mrrooby', 'ESP32', NULL, 3, TRUE UNION ALL
    SELECT 'mrrooby', NULL, 'TL-WR841N v9', 2, TRUE UNION ALL
    SELECT 'salaan', NULL, 'monotron', 1, TRUE UNION ALL
    SELECT 'salaan', 'TL072', NULL, 6, TRUE UNION ALL
    SELECT 'salaan', 'NE5532', NULL, 4, TRUE UNION ALL
    SELECT 'salaan', 'PT2399', NULL, 2, FALSE UNION ALL
    SELECT 'harry', NULL, '4 Model B', 1, TRUE UNION ALL
    SELECT 'harry', 'RP2040', NULL, 5, TRUE UNION ALL
    SELECT 'harry', 'ATmega328P', NULL, 8, TRUE UNION ALL
    SELECT 'harry', 'CH340G', NULL, 5, TRUE UNION ALL
    SELECT 'samara_morgaan', NULL, 'Fairphone 4', 1, TRUE UNION ALL
    SELECT 'samara_morgaan', NULL, 'Archer C7 v2', 1, TRUE UNION ALL
    SELECT 'samara_morgaan', 'TP4056', NULL, 12, TRUE UNION ALL
    SELECT 'samara_morgaan', 'IRFZ44N', NULL, 6, TRUE UNION ALL
    SELECT 'awrness', NULL, 'Tube Screamer TS808', 1, TRUE UNION ALL
    SELECT 'awrness', 'TDA2030A', NULL, 3, TRUE UNION ALL
    SELECT 'awrness', 'BD139', NULL, 10, TRUE UNION ALL
    SELECT 'awrness', 'BD140', NULL, 10, TRUE UNION ALL
    SELECT 'arcy_morderca', NULL, 'Flipper Zero', 1, FALSE UNION ALL
    SELECT 'arcy_morderca', NULL, 'Mouse (RP2040)', 1, TRUE UNION ALL
    SELECT 'arcy_morderca', 'PMW3360DM-T2QU', NULL, 2, TRUE UNION ALL
    SELECT 'arcy_morderca', 'STM32F103C8T6', NULL, 4, TRUE
) x
JOIN users u ON u.username = x.un
LEFT JOIN components c ON c.part_number = x.pn
LEFT JOIN devices d ON d.model = x.dm;

-- ---------------------------------------------------------------------------
-- Ogłoszenia (listings): oddam / szukam / sprzedam / wymienię, część sprzedana
-- ---------------------------------------------------------------------------
INSERT INTO listings (user_id, type, title, description, component_id, device_id, price,
                      latitude, longitude, is_active, trust_points,
                      sold_price, buyer_id, sold_at, created_at)
SELECT u.id, x.tp, x.title, x.descr, c.id, d.id, x.price, x.lat, x.lng,
       x.sold_days IS NULL, x.votes,
       x.sold_price, b.id,
       IF(x.sold_days IS NULL, NULL, NOW() - INTERVAL x.sold_days DAY),
       NOW() - INTERVAL x.age_days DAY
FROM (
    SELECT 'mrrooby' un, 'give' tp, 'Oddam routery TP-Link' title, 'Dwa sprawne TL-WR841N, do odbioru osobistego.' descr, NULL pn, 'TL-WR841N v9' dm, NULL price, 50.064650 lat, 19.944980 lng, NULL buyer, NULL sold_price, NULL sold_days, 4 votes, 10 age_days UNION ALL
    SELECT 'mrrooby', 'sell', 'ESP32 z demontażu', 'Wylutowane, sprawdzone.', 'ESP32', NULL, 15.00, 50.061430, 19.936580, 'harry', 14.00, 20, 3, 30 UNION ALL
    SELECT 'salaan', 'seek', 'Szukam PT2399', 'Potrzebne do budowy delaya.', 'PT2399', NULL, NULL, 52.229680, 21.012230, NULL, NULL, NULL, 1, 5 UNION ALL
    SELECT 'salaan', 'sell', 'Korg monotron', 'Sprawny, bez pudełka.', NULL, 'monotron', 180.00, 52.231950, 21.006720, 'awrness', 170.00, 3, 5, 12 UNION ALL
    SELECT 'harry', 'trade', 'Wymienię RP2040 na ATmega32U4', 'Mam kilka RP2040, szukam ATmega32U4.', 'RP2040', NULL, NULL, 51.107880, 17.038540, NULL, NULL, NULL, 2, 7 UNION ALL
    SELECT 'harry', 'sell', 'RP2040 nowe', 'Z rolki, 1 sztuka.', 'RP2040', NULL, 6.00, 51.110000, 17.030000, 'arcy_morderca', 5.50, 25, 3, 40 UNION ALL
    SELECT 'harry', 'sell', 'RP2040 z demontażu', 'Wylutowane z makropada.', 'RP2040', NULL, 5.00, 51.110000, 17.030000, 'mrrooby', 4.50, 5, 3, 9 UNION ALL
    SELECT 'samara_morgaan', 'sell', 'Fairphone 4 – uszkodzony', 'Działa, ale zbity wyświetlacz.', NULL, 'Fairphone 4', 450.00, 54.352030, 18.646640, NULL, NULL, NULL, 2, 3 UNION ALL
    SELECT 'samara_morgaan', 'give', 'Oddam moduły TP4056', 'Kilkanaście sztuk z powerbanków.', 'TP4056', NULL, NULL, 54.347000, 18.650000, NULL, NULL, NULL, 3, 8 UNION ALL
    SELECT 'awrness', 'sell', 'TDA2030A x3', 'Z głośników komputerowych.', 'TDA2030A', NULL, 12.00, 50.259900, 19.021600, 'salaan', 10.00, 15, 4, 21 UNION ALL
    SELECT 'awrness', 'seek', 'Szukam Tube Screamera do naprawy', 'Może być uszkodzony.', NULL, 'Tube Screamer TS808', NULL, 50.264900, 19.023800, NULL, NULL, NULL, 0, 2 UNION ALL
    SELECT 'arcy_morderca', 'sell', 'Czujnik PMW3360', 'Z rozebranej myszy.', 'PMW3360DM-T2QU', NULL, 40.00, 53.428540, 14.552810, 'samara_morgaan', 38.00, 2, 3, 6 UNION ALL
    SELECT 'arcy_morderca', 'trade', 'Wymienię STM32F103 na ESP32', NULL, 'STM32F103C8T6', NULL, NULL, 53.430000, 14.550000, NULL, NULL, NULL, 1, 4
) x
JOIN users u ON u.username = x.un
LEFT JOIN users b ON b.username = x.buyer
LEFT JOIN components c ON c.part_number = x.pn
LEFT JOIN devices d ON d.model = x.dm;

-- ---------------------------------------------------------------------------
-- Usterki konkretnych egzemplarzy (faults)
-- ---------------------------------------------------------------------------
INSERT INTO faults (listing_id, inventory_item_id, component_id, description)
SELECT l.id, NULL, NULL, 'Zbity wyświetlacz, dotyk działa częściowo.'
FROM listings l WHERE l.title = 'Fairphone 4 – uszkodzony';

INSERT INTO faults (listing_id, inventory_item_id, component_id, description)
SELECT NULL, i.id, c.id, 'Nie łapie Wi-Fi 5 GHz, prawdopodobnie uszkodzony układ radiowy.'
FROM inventory_items i
JOIN users u ON u.id = i.user_id AND u.username = 'samara_morgaan'
JOIN devices d ON d.id = i.device_id AND d.model = 'Archer C7 v2'
JOIN components c ON c.part_number = 'QCA9880';

INSERT INTO faults (listing_id, inventory_item_id, component_id, description)
SELECT NULL, i.id, NULL, 'Trzeszczy potencjometr DRIVE.'
FROM inventory_items i
JOIN users u ON u.id = i.user_id AND u.username = 'awrness'
JOIN devices d ON d.id = i.device_id AND d.model = 'Tube Screamer TS808';

-- ---------------------------------------------------------------------------
-- Forum
-- ---------------------------------------------------------------------------
INSERT INTO forum_threads (author_id, title) VALUES
(@ki, 'Jak bezpiecznie wylutować układy QFN?'),
(@rc, 'Wzmacniacz z TDA2030A z głośników komputerowych');

SET @t1 = (SELECT id FROM forum_threads WHERE title = 'Jak bezpiecznie wylutować układy QFN?');
SET @t2 = (SELECT id FROM forum_threads WHERE title = 'Wzmacniacz z TDA2030A z głośników komputerowych');

INSERT INTO forum_thread_tags (thread_id, tag) VALUES
(@t1, 'lutowanie'),
(@t1, 'odzysk'),
(@t1, 'hot-air'),
(@t2, 'diy'),
(@t2, 'wzmacniacz'),
(@t2, 'zasilacz'),
(@t2, 'odzysk');

INSERT INTO forum_posts (thread_id, author_id, content) VALUES
(@t1, @ki, 'Mam kilka płytek z routerów i chcę odzyskać układy QFN. Hot air czy grzałka od spodu?'),
(@t1, @bf, 'Najpierw podgrzej płytkę od spodu do ok. 150°C, potem hot air. Dużo topnika.'),
(@t1, @ap, 'Dodaj trochę stopu niskotopliwego, wtedy schodzi dużo łatwiej.'),
(@t2, @rc, 'Wylutowałem trzy TDA2030A. Ktoś ma sprawdzony schemat na zasilanie symetryczne?'),
(@t2, @kw, 'Nota katalogowa ST ma gotowy układ aplikacyjny, działa bez zmian.');

-- ---------------------------------------------------------------------------
-- Głosy zaufania (content_votes) dla ogłoszeń; trust_points służy tu tymczasowo jako liczba głosów
-- ---------------------------------------------------------------------------
INSERT INTO content_votes (user_id, item_type, item_id, weight)
SELECT v.id, 'listing', l.id, 1
FROM listings l
JOIN users v ON v.username IN ('mrrooby', 'salaan', 'harry', 'samara_morgaan', 'awrness', 'arcy_morderca')
WHERE v.id <> l.user_id
  AND (SELECT COUNT(*) FROM users v2
       WHERE v2.username IN ('mrrooby', 'salaan', 'harry', 'samara_morgaan', 'awrness', 'arcy_morderca')
         AND v2.id <> l.user_id AND v2.id < v.id) < l.trust_points;

-- Punkty zaufania = suma wag głosów
UPDATE listings l
SET trust_points = (SELECT COALESCE(SUM(v.weight), 0) FROM content_votes v WHERE v.item_type = 'listing' AND v.item_id = l.id);

-- ---------------------------------------------------------------------------
-- Punkty (point_events) i suma w users.points
-- ---------------------------------------------------------------------------
INSERT INTO point_events (user_id, action, ref_id, points)
SELECT user_id, 'listing_added', id, 5 FROM listings WHERE user_id IN (@bf, @ki, @ka, @kw, @rc, @ap);

INSERT INTO point_events (user_id, action, ref_id, points)
SELECT user_id, 'item_sold', id, 10 FROM listings WHERE sold_at IS NOT NULL AND user_id IN (@bf, @ki, @ka, @kw, @rc, @ap);

INSERT INTO point_events (user_id, action, ref_id, points)
SELECT buyer_id, 'item_bought', id, 5 FROM listings WHERE buyer_id IN (@bf, @ki, @ka, @kw, @rc, @ap);

INSERT INTO point_events (user_id, action, ref_id, points)
SELECT author_id, 'forum_post_added', id, 2 FROM forum_posts WHERE author_id IN (@bf, @ki, @ka, @kw, @rc, @ap);

UPDATE users u
SET points = (SELECT COALESCE(SUM(p.points), 0) FROM point_events p WHERE p.user_id = u.id)
WHERE u.id IN (@bf, @ki, @ka, @kw, @rc, @ap);

COMMIT;
