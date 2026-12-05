-- Syntetyczni użytkownicy z przykładową aktywnością (zapasy, ogłoszenia,
-- usterki, forum, głosy, punkty). Uruchamiane ręcznie po seed.sql i seed2.sql.
-- Hasło każdego użytkownika: haslo123 (bcrypt).

SET NAMES utf8mb4;
START TRANSACTION;

SET @pw = '$2b$12$OD7NTx8sJmIN1q1B1ffc4OxiZnWrO7t2q0u5jgPi7YIYWU6nVyNCS';

INSERT INTO users (username, email, password_hash) VALUES
('bfaruga',     'bartosz.faruga@example.com',      @pw),
('kiharatyk',   'kinga.haratyk@example.com',       @pw),
('kaharatyk',   'kamil.haratyk@example.com',       @pw),
('kwoloszyn',   'konrad.woloszyn@example.com',     @pw),
('rczarny',     'roman.czarny@example.com',        @pw),
('apolkowski',  'aleksander.polkowski@example.com', @pw);

SET @bf = (SELECT id FROM users WHERE username = 'bfaruga');
SET @ki = (SELECT id FROM users WHERE username = 'kiharatyk');
SET @ka = (SELECT id FROM users WHERE username = 'kaharatyk');
SET @kw = (SELECT id FROM users WHERE username = 'kwoloszyn');
SET @rc = (SELECT id FROM users WHERE username = 'rczarny');
SET @ap = (SELECT id FROM users WHERE username = 'apolkowski');

-- ---------------------------------------------------------------------------
-- Zapasy (inventory_items)
-- ---------------------------------------------------------------------------
INSERT INTO inventory_items (user_id, component_id, device_id, quantity, is_public)
SELECT u.id, c.id, d.id, x.qty, x.pub
FROM (
    SELECT 'bfaruga' un, NULL pn, 'Pinecil V2' dm, 1 qty, TRUE pub UNION ALL
    SELECT 'bfaruga', 'NE555', NULL, 10, TRUE UNION ALL
    SELECT 'bfaruga', 'LM317', NULL, 4, TRUE UNION ALL
    SELECT 'bfaruga', 'ESP32', NULL, 3, TRUE UNION ALL
    SELECT 'bfaruga', NULL, 'TL-WR841N v9', 2, TRUE UNION ALL
    SELECT 'kiharatyk', NULL, 'monotron', 1, TRUE UNION ALL
    SELECT 'kiharatyk', 'TL072', NULL, 6, TRUE UNION ALL
    SELECT 'kiharatyk', 'NE5532', NULL, 4, TRUE UNION ALL
    SELECT 'kiharatyk', 'PT2399', NULL, 2, FALSE UNION ALL
    SELECT 'kaharatyk', NULL, '4 Model B', 1, TRUE UNION ALL
    SELECT 'kaharatyk', 'RP2040', NULL, 5, TRUE UNION ALL
    SELECT 'kaharatyk', 'ATmega328P', NULL, 8, TRUE UNION ALL
    SELECT 'kaharatyk', 'CH340G', NULL, 5, TRUE UNION ALL
    SELECT 'kwoloszyn', NULL, 'Fairphone 4', 1, TRUE UNION ALL
    SELECT 'kwoloszyn', NULL, 'Archer C7 v2', 1, TRUE UNION ALL
    SELECT 'kwoloszyn', 'TP4056', NULL, 12, TRUE UNION ALL
    SELECT 'kwoloszyn', 'IRFZ44N', NULL, 6, TRUE UNION ALL
    SELECT 'rczarny', NULL, 'Tube Screamer TS808', 1, TRUE UNION ALL
    SELECT 'rczarny', 'TDA2030A', NULL, 3, TRUE UNION ALL
    SELECT 'rczarny', 'BD139', NULL, 10, TRUE UNION ALL
    SELECT 'rczarny', 'BD140', NULL, 10, TRUE UNION ALL
    SELECT 'apolkowski', NULL, 'Flipper Zero', 1, FALSE UNION ALL
    SELECT 'apolkowski', NULL, 'Mouse (RP2040)', 1, TRUE UNION ALL
    SELECT 'apolkowski', 'PMW3360DM-T2QU', NULL, 2, TRUE UNION ALL
    SELECT 'apolkowski', 'STM32F103C8T6', NULL, 4, TRUE
) x
JOIN users u ON u.username = x.un
LEFT JOIN components c ON c.part_number = x.pn
LEFT JOIN devices d ON d.model = x.dm;

-- ---------------------------------------------------------------------------
-- Ogłoszenia (listings): oddam / szukam / sprzedam / wymienię, część sprzedana
-- ---------------------------------------------------------------------------
INSERT INTO listings (user_id, type, title, description, component_id, device_id, price,
                      latitude, longitude, is_active, vote_count, is_verified,
                      sold_price, buyer_id, sold_at, created_at)
SELECT u.id, x.tp, x.title, x.descr, c.id, d.id, x.price, x.lat, x.lng,
       x.sold_days IS NULL, x.votes, x.votes >= 3,
       x.sold_price, b.id,
       IF(x.sold_days IS NULL, NULL, NOW() - INTERVAL x.sold_days DAY),
       NOW() - INTERVAL x.age_days DAY
FROM (
    SELECT 'bfaruga' un, 'give' tp, 'Oddam routery TP-Link' title, 'Dwa sprawne TL-WR841N, do odbioru osobistego.' descr, NULL pn, 'TL-WR841N v9' dm, NULL price, 50.064650 lat, 19.944980 lng, NULL buyer, NULL sold_price, NULL sold_days, 4 votes, 10 age_days UNION ALL
    SELECT 'bfaruga', 'sell', 'ESP32 z demontażu', 'Wylutowane, sprawdzone.', 'ESP32', NULL, 15.00, 50.061430, 19.936580, 'kaharatyk', 14.00, 20, 3, 30 UNION ALL
    SELECT 'kiharatyk', 'seek', 'Szukam PT2399', 'Potrzebne do budowy delaya.', 'PT2399', NULL, NULL, 52.229680, 21.012230, NULL, NULL, NULL, 1, 5 UNION ALL
    SELECT 'kiharatyk', 'sell', 'Korg monotron', 'Sprawny, bez pudełka.', NULL, 'monotron', 180.00, 52.231950, 21.006720, 'rczarny', 170.00, 3, 5, 12 UNION ALL
    SELECT 'kaharatyk', 'trade', 'Wymienię RP2040 na ATmega32U4', 'Mam kilka RP2040, szukam ATmega32U4.', 'RP2040', NULL, NULL, 51.107880, 17.038540, NULL, NULL, NULL, 2, 7 UNION ALL
    SELECT 'kaharatyk', 'sell', 'RP2040 nowe', 'Z rolki, 1 sztuka.', 'RP2040', NULL, 6.00, 51.110000, 17.030000, 'apolkowski', 5.50, 25, 3, 40 UNION ALL
    SELECT 'kaharatyk', 'sell', 'RP2040 z demontażu', 'Wylutowane z makropada.', 'RP2040', NULL, 5.00, 51.110000, 17.030000, 'bfaruga', 4.50, 5, 3, 9 UNION ALL
    SELECT 'kwoloszyn', 'sell', 'Fairphone 4 – uszkodzony', 'Działa, ale zbity wyświetlacz.', NULL, 'Fairphone 4', 450.00, 54.352030, 18.646640, NULL, NULL, NULL, 2, 3 UNION ALL
    SELECT 'kwoloszyn', 'give', 'Oddam moduły TP4056', 'Kilkanaście sztuk z powerbanków.', 'TP4056', NULL, NULL, 54.347000, 18.650000, NULL, NULL, NULL, 3, 8 UNION ALL
    SELECT 'rczarny', 'sell', 'TDA2030A x3', 'Z głośników komputerowych.', 'TDA2030A', NULL, 12.00, 50.259900, 19.021600, 'kiharatyk', 10.00, 15, 4, 21 UNION ALL
    SELECT 'rczarny', 'seek', 'Szukam Tube Screamera do naprawy', 'Może być uszkodzony.', NULL, 'Tube Screamer TS808', NULL, 50.264900, 19.023800, NULL, NULL, NULL, 0, 2 UNION ALL
    SELECT 'apolkowski', 'sell', 'Czujnik PMW3360', 'Z rozebranej myszy.', 'PMW3360DM-T2QU', NULL, 40.00, 53.428540, 14.552810, 'kwoloszyn', 38.00, 2, 3, 6 UNION ALL
    SELECT 'apolkowski', 'trade', 'Wymienię STM32F103 na ESP32', NULL, 'STM32F103C8T6', NULL, NULL, 53.430000, 14.550000, NULL, NULL, NULL, 1, 4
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
JOIN users u ON u.id = i.user_id AND u.username = 'kwoloszyn'
JOIN devices d ON d.id = i.device_id AND d.model = 'Archer C7 v2'
JOIN components c ON c.part_number = 'QCA9880';

INSERT INTO faults (listing_id, inventory_item_id, component_id, description)
SELECT NULL, i.id, NULL, 'Trzeszczy potencjometr DRIVE.'
FROM inventory_items i
JOIN users u ON u.id = i.user_id AND u.username = 'rczarny'
JOIN devices d ON d.id = i.device_id AND d.model = 'Tube Screamer TS808';

-- ---------------------------------------------------------------------------
-- Forum
-- ---------------------------------------------------------------------------
INSERT INTO forum_threads (author_id, title) VALUES
(@ki, 'Jak bezpiecznie wylutować układy QFN?'),
(@rc, 'Wzmacniacz z TDA2030A z głośników komputerowych');

SET @t1 = (SELECT id FROM forum_threads WHERE title = 'Jak bezpiecznie wylutować układy QFN?');
SET @t2 = (SELECT id FROM forum_threads WHERE title = 'Wzmacniacz z TDA2030A z głośników komputerowych');

INSERT INTO forum_posts (thread_id, author_id, content) VALUES
(@t1, @ki, 'Mam kilka płytek z routerów i chcę odzyskać układy QFN. Hot air czy grzałka od spodu?'),
(@t1, @bf, 'Najpierw podgrzej płytkę od spodu do ok. 150°C, potem hot air. Dużo topnika.'),
(@t1, @ap, 'Dodaj trochę stopu niskotopliwego, wtedy schodzi dużo łatwiej.'),
(@t2, @rc, 'Wylutowałem trzy TDA2030A. Ktoś ma sprawdzony schemat na zasilanie symetryczne?'),
(@t2, @kw, 'Nota katalogowa ST ma gotowy układ aplikacyjny, działa bez zmian.');

-- ---------------------------------------------------------------------------
-- Głosy weryfikacji (content_votes) dla ogłoszeń
-- ---------------------------------------------------------------------------
INSERT INTO content_votes (user_id, item_type, item_id)
SELECT v.id, 'listing', l.id
FROM listings l
JOIN users v ON v.username IN ('bfaruga', 'kiharatyk', 'kaharatyk', 'kwoloszyn', 'rczarny', 'apolkowski')
WHERE v.id <> l.user_id
  AND (SELECT COUNT(*) FROM users v2
       WHERE v2.username IN ('bfaruga', 'kiharatyk', 'kaharatyk', 'kwoloszyn', 'rczarny', 'apolkowski')
         AND v2.id <> l.user_id AND v2.id < v.id) < l.vote_count;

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
