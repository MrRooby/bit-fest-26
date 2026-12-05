-- Dane startowe: urządzenia z publiczną dokumentacją i ich główne układy
-- oraz popularne komponenty spotykane w elektrośmieciach.
-- Uruchamiane ręcznie na istniejącej bazie (patrz DB.md).
-- Linki do dokumentacji tylko tam, gdzie zostały sprawdzone; reszta NULL.

SET NAMES utf8mb4;
START TRANSACTION;

-- Użytkownik systemowy jako autor danych startowych (bez możliwości logowania).
INSERT INTO users (username, email, password_hash) VALUES ('system', 'system@localhost', '!');
SET @sys = LAST_INSERT_ID();

-- ---------------------------------------------------------------------------
-- Urządzenia
-- ---------------------------------------------------------------------------
INSERT INTO devices (manufacturer, model, category, description, manufacturer_doc_url, is_verified, created_by) VALUES
('Framework', 'Laptop 13', 'laptop', 'Modułowy laptop. Producent publikuje CAD obudowy, pinouty i częściowe schematy płyty głównej.', 'https://github.com/FrameworkComputer/Framework-Laptop-13', TRUE, @sys),
('Framework', 'Laptop 16', 'laptop', 'Modułowy laptop 16". Dokumentacja modułów i interfejsów publikowana przez producenta.', 'https://github.com/FrameworkComputer/Framework-Laptop-16', TRUE, @sys),
('PINE64', 'Pinecil V1', 'lutownica', 'Lutownica USB-C z mikrokontrolerem RISC-V. Pełne schematy publikowane przez producenta.', 'https://pine64.org/documentation/Pinecil/Further_information/Schematics_and_datasheets/', TRUE, @sys),
('PINE64', 'Pinecil V2', 'lutownica', 'Lutownica USB-C z BL706 (RISC-V + BLE). Pełne schematy publikowane przez producenta.', 'https://pine64.org/documentation/Pinecil/Further_information/Schematics_and_datasheets/', TRUE, @sys),
('PINE64', 'Pinebook Pro', 'laptop', 'Laptop ARM na RK3399. Schematy płyty głównej i płytki pomocniczej publikowane przez producenta.', 'https://pine64.org/documentation/Pinebook_Pro/Further_information/Schematics_and_certifications/', TRUE, @sys),
('PINE64', 'PinePhone', 'telefon', 'Telefon z Linuksem na Allwinner A64. Schematy płyty głównej publikowane przez producenta.', 'https://pine64.org/documentation/PinePhone/Further_information/Schematics_and_certifications', TRUE, @sys),
('PINE64', 'PinePhone Pro', 'telefon', 'Telefon z Linuksem na RK3399S. Schematy płyty głównej publikowane przez producenta.', 'https://pine64.org/documentation/PinePhone_Pro/Further_information/Datasheets_schematics_and_certifications/', TRUE, @sys),
('MNT Research', 'Reform 2', 'laptop', 'Otwarty laptop ARM. Schematy i projekty PCB na licencji CERN-OHL-S.', 'https://mntre.com/sources.html', TRUE, @sys),
('Flipper Devices', 'Flipper Zero', 'narzędzie', 'Multinarzędzie radiowe (Sub-GHz, NFC, RFID, IR). Schematy publikowane przez producenta.', 'https://docs.flipper.net/zero/development/hardware/schematic', TRUE, @sys),
('Raspberry Pi', '4 Model B', 'komputer jednopłytkowy', 'Komputer jednopłytkowy na BCM2711. Producent publikuje uproszczone schematy.', 'https://pip.raspberrypi.com/categories/545', TRUE, @sys),
('Arduino', 'UNO R3', 'płytka rozwojowa', 'Płytka z ATmega328P. Otwarty projekt sprzętu.', 'https://docs.arduino.cc/hardware/uno-rev3/', TRUE, @sys);

-- ---------------------------------------------------------------------------
-- Komponenty
-- ---------------------------------------------------------------------------
INSERT INTO components (part_number, name, manufacturer, category, description, manufacturer_doc_url, is_verified, created_by) VALUES
-- układy z urządzeń powyżej
('GD32VF103TBU6', 'Mikrokontroler RISC-V', 'GigaDevice', 'mikrokontroler', 'MCU RISC-V 108 MHz, użyty w Pinecil V1.', NULL, TRUE, @sys),
('BL706', 'SoC RISC-V z BLE / 802.15.4', 'Bouffalo Lab', 'mikrokontroler', 'MCU RISC-V z radiem 2,4 GHz, użyty w Pinecil V2.', NULL, TRUE, @sys),
('BMA223', 'Akcelerometr 3-osiowy', 'Bosch', 'czujnik', 'Akcelerometr, użyty w Pinecil V2.', NULL, TRUE, @sys),
('FUSB302B', 'Kontroler USB Type-C / PD', 'onsemi', 'interfejs', 'Kontroler USB-C z obsługą Power Delivery.', 'https://www.onsemi.com/products/interfaces/usb-type-c/fusb302b', TRUE, @sys),
('RK3399', 'SoC ARM (2x A72 + 4x A53)', 'Rockchip', 'procesor', 'SoC sześciordzeniowy z GPU Mali-T860.', NULL, TRUE, @sys),
('RK3399S', 'SoC ARM (2x A72 + 4x A53)', 'Rockchip', 'procesor', 'Wariant RK3399 o obniżonym poborze mocy, użyty w PinePhone Pro.', NULL, TRUE, @sys),
('RK808', 'PMIC', 'Rockchip', 'zasilanie', 'Układ zarządzania zasilaniem dla RK3399.', NULL, TRUE, @sys),
('ES8316', 'Kodek audio', 'Everest Semiconductor', 'audio', 'Kodek audio stereo z wzmacniaczem słuchawkowym.', NULL, TRUE, @sys),
('A64', 'SoC ARM (4x Cortex-A53)', 'Allwinner', 'procesor', 'SoC czterordzeniowy z GPU Mali-400 MP2.', NULL, TRUE, @sys),
('AXP803', 'PMIC', 'X-Powers', 'zasilanie', 'Układ zarządzania zasilaniem i ładowaniem baterii.', NULL, TRUE, @sys),
('EG25-G', 'Modem LTE z GNSS', 'Quectel', 'moduł radiowy', 'Modem LTE/WCDMA/GSM z GPS/GLONASS/BeiDou/Galileo.', NULL, TRUE, @sys),
('RTL8723CS', 'Moduł Wi-Fi + Bluetooth', 'Realtek', 'moduł radiowy', 'Wi-Fi 802.11 b/g/n i Bluetooth 4.0 przez SDIO.', NULL, TRUE, @sys),
('GC2145', 'Sensor kamery 2 MP', 'GalaxyCore', 'czujnik', 'Sensor obrazu CMOS, przednia kamera PinePhone.', NULL, TRUE, @sys),
('LIS3MDL', 'Magnetometr 3-osiowy', 'STMicroelectronics', 'czujnik', 'Magnetometr cyfrowy I2C/SPI.', 'https://www.st.com/en/mems-and-sensors/lis3mdl.html', TRUE, @sys),
('i.MX8MQ', 'SoC ARM (4x Cortex-A53)', 'NXP', 'procesor', 'SoC aplikacyjny z GPU Vivante, w module Nitrogen8M MNT Reform 2.', NULL, TRUE, @sys),
('LPC11U24', 'Mikrokontroler ARM Cortex-M0', 'NXP', 'mikrokontroler', 'MCU, kontroler systemowy płyty MNT Reform 2.', NULL, TRUE, @sys),
('ATmega32U4', 'Mikrokontroler AVR z USB', 'Microchip', 'mikrokontroler', 'MCU 8-bit z natywnym USB.', 'https://www.microchip.com/en-us/product/ATmega32U4', TRUE, @sys),
('STM32WB55RG', 'Mikrokontroler ARM z BLE', 'STMicroelectronics', 'mikrokontroler', 'Dwurdzeniowy MCU (Cortex-M4 + M0+) z radiem 2,4 GHz.', 'https://www.st.com/en/microcontrollers-microprocessors/stm32wb55rg.html', TRUE, @sys),
('CC1101', 'Transceiver Sub-1 GHz', 'Texas Instruments', 'moduł radiowy', 'Transceiver radiowy 300–928 MHz.', 'https://www.ti.com/product/CC1101', TRUE, @sys),
('ST25R3916', 'Czytnik NFC', 'STMicroelectronics', 'interfejs', 'Wielofunkcyjny układ NFC / HF RFID.', 'https://www.st.com/en/nfc/st25r3916.html', TRUE, @sys),
('BQ25896', 'Ładowarka Li-Ion', 'Texas Instruments', 'zasilanie', 'Ładowarka jednoogniwowa z I2C.', 'https://www.ti.com/product/BQ25896', TRUE, @sys),
('BQ27220', 'Wskaźnik naładowania baterii', 'Texas Instruments', 'zasilanie', 'Fuel gauge dla jednego ogniwa.', 'https://www.ti.com/product/BQ27220', TRUE, @sys),
('BCM2711', 'SoC ARM (4x Cortex-A72)', 'Broadcom', 'procesor', 'SoC Raspberry Pi 4.', NULL, TRUE, @sys),
('VL805', 'Kontroler USB 3.0 (PCIe)', 'VIA Labs', 'interfejs', 'Kontroler hosta USB 3.0.', NULL, TRUE, @sys),
('BCM54213PE', 'PHY Gigabit Ethernet', 'Broadcom', 'interfejs', 'Układ warstwy fizycznej Ethernet 1 Gb/s.', NULL, TRUE, @sys),
('MxL7704', 'PMIC', 'MaxLinear', 'zasilanie', 'Układ zarządzania zasilaniem Raspberry Pi 4.', NULL, TRUE, @sys),
('ATmega328P', 'Mikrokontroler AVR', 'Microchip', 'mikrokontroler', 'MCU 8-bit, 32 KB Flash.', 'https://www.microchip.com/en-us/product/ATmega328P', TRUE, @sys),
('ATmega16U2', 'Mikrokontroler AVR z USB', 'Microchip', 'mikrokontroler', 'MCU 8-bit z USB, konwerter USB-UART w Arduino UNO.', 'https://www.microchip.com/en-us/product/ATmega16U2', TRUE, @sys),
('NCP1117ST50T3G', 'Stabilizator LDO 5 V', 'onsemi', 'zasilanie', 'Liniowy stabilizator 5 V, 1 A.', NULL, TRUE, @sys),
('LP2985-33', 'Stabilizator LDO 3,3 V', 'Texas Instruments', 'zasilanie', 'Liniowy stabilizator 3,3 V, 150 mA.', 'https://www.ti.com/product/LP2985', TRUE, @sys),
('LMV358', 'Podwójny wzmacniacz operacyjny', 'Texas Instruments', 'wzmacniacz', 'Niskonapięciowy wzmacniacz operacyjny rail-to-rail.', 'https://www.ti.com/product/LMV358', TRUE, @sys),
-- popularne komponenty z elektrośmieci
('NE555', 'Timer 555', 'Texas Instruments', 'układ scalony', 'Klasyczny układ czasowy.', 'https://www.ti.com/product/NE555', TRUE, @sys),
('LM358', 'Podwójny wzmacniacz operacyjny', 'Texas Instruments', 'wzmacniacz', 'Popularny wzmacniacz operacyjny ogólnego zastosowania.', 'https://www.ti.com/product/LM358', TRUE, @sys),
('LM317', 'Regulowany stabilizator napięcia', 'Texas Instruments', 'zasilanie', 'Liniowy stabilizator 1,25–37 V, 1,5 A.', 'https://www.ti.com/product/LM317', TRUE, @sys),
('TL072', 'Podwójny wzmacniacz operacyjny JFET', 'Texas Instruments', 'wzmacniacz', 'Niskoszumowy wzmacniacz, częsty w sprzęcie audio.', 'https://www.ti.com/product/TL072', TRUE, @sys),
('NE5532', 'Podwójny wzmacniacz operacyjny audio', 'Texas Instruments', 'wzmacniacz', 'Niskoszumowy wzmacniacz, standard w sprzęcie studyjnym.', 'https://www.ti.com/product/NE5532', TRUE, @sys),
('LM386', 'Wzmacniacz mocy audio', 'Texas Instruments', 'wzmacniacz', 'Mały wzmacniacz mocy do głośników.', 'https://www.ti.com/product/LM386', TRUE, @sys),
('L7805', 'Stabilizator 5 V', 'STMicroelectronics', 'zasilanie', 'Liniowy stabilizator 5 V, 1,5 A (seria 78xx).', NULL, TRUE, @sys),
('BC547', 'Tranzystor NPN', NULL, 'tranzystor', 'Tranzystor małej mocy ogólnego zastosowania.', NULL, TRUE, @sys),
('2N3904', 'Tranzystor NPN', NULL, 'tranzystor', 'Tranzystor małej mocy ogólnego zastosowania.', NULL, TRUE, @sys),
('2N2222A', 'Tranzystor NPN', NULL, 'tranzystor', 'Tranzystor przełączający ogólnego zastosowania.', NULL, TRUE, @sys),
('IRF540N', 'Tranzystor MOSFET N', 'Infineon', 'tranzystor', 'MOSFET mocy 100 V, 33 A.', NULL, TRUE, @sys),
('1N4007', 'Dioda prostownicza', NULL, 'dioda', 'Dioda 1 A, 1000 V.', NULL, TRUE, @sys),
('1N4148', 'Dioda sygnałowa', NULL, 'dioda', 'Szybka dioda przełączająca małej mocy.', NULL, TRUE, @sys);

-- ---------------------------------------------------------------------------
-- Zawartość urządzeń (tylko główne układy potwierdzone w dokumentacji)
-- ---------------------------------------------------------------------------
INSERT INTO device_components (device_id, component_id, quantity)
SELECT d.id, c.id, 1
FROM (
    SELECT 'Pinecil V1' AS model, 'GD32VF103TBU6' AS part UNION ALL
    SELECT 'Pinecil V1', 'FUSB302B' UNION ALL
    SELECT 'Pinecil V2', 'BL706' UNION ALL
    SELECT 'Pinecil V2', 'BMA223' UNION ALL
    SELECT 'Pinecil V2', 'FUSB302B' UNION ALL
    SELECT 'Pinebook Pro', 'RK3399' UNION ALL
    SELECT 'Pinebook Pro', 'RK808' UNION ALL
    SELECT 'Pinebook Pro', 'ES8316' UNION ALL
    SELECT 'Pinebook Pro', 'FUSB302B' UNION ALL
    SELECT 'PinePhone', 'A64' UNION ALL
    SELECT 'PinePhone', 'AXP803' UNION ALL
    SELECT 'PinePhone', 'EG25-G' UNION ALL
    SELECT 'PinePhone', 'RTL8723CS' UNION ALL
    SELECT 'PinePhone', 'GC2145' UNION ALL
    SELECT 'PinePhone', 'LIS3MDL' UNION ALL
    SELECT 'PinePhone Pro', 'RK3399S' UNION ALL
    SELECT 'PinePhone Pro', 'EG25-G' UNION ALL
    SELECT 'Reform 2', 'i.MX8MQ' UNION ALL
    SELECT 'Reform 2', 'LPC11U24' UNION ALL
    SELECT 'Reform 2', 'ATmega32U4' UNION ALL
    SELECT 'Flipper Zero', 'STM32WB55RG' UNION ALL
    SELECT 'Flipper Zero', 'CC1101' UNION ALL
    SELECT 'Flipper Zero', 'ST25R3916' UNION ALL
    SELECT 'Flipper Zero', 'BQ25896' UNION ALL
    SELECT 'Flipper Zero', 'BQ27220' UNION ALL
    SELECT '4 Model B', 'BCM2711' UNION ALL
    SELECT '4 Model B', 'VL805' UNION ALL
    SELECT '4 Model B', 'BCM54213PE' UNION ALL
    SELECT '4 Model B', 'MxL7704' UNION ALL
    SELECT 'UNO R3', 'ATmega328P' UNION ALL
    SELECT 'UNO R3', 'ATmega16U2' UNION ALL
    SELECT 'UNO R3', 'NCP1117ST50T3G' UNION ALL
    SELECT 'UNO R3', 'LP2985-33' UNION ALL
    SELECT 'UNO R3', 'LMV358'
) m
JOIN devices d ON d.model = m.model
JOIN components c ON c.part_number = m.part;

-- Komponenty z ręcznych seedów zespołu (patrz DB.md, kolumna source).
UPDATE components SET source = 'manual' WHERE created_by = @sys AND source = 'user';

COMMIT;
