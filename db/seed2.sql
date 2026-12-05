-- Dane startowe cz. 2: popularne komponenty z elektrośmieci
-- i kolejne urządzenia z publiczną dokumentacją.
-- Uruchamiane ręcznie po db/seed.sql.

SET NAMES utf8mb4;
START TRANSACTION;

SET @sys = (SELECT id FROM users WHERE username = 'system');

-- ---------------------------------------------------------------------------
-- Popularne komponenty
-- ---------------------------------------------------------------------------
INSERT INTO components (part_number, name, manufacturer, category, description, manufacturer_doc_url, is_verified, created_by) VALUES
-- wzmacniacze operacyjne i komparatory
('LM324', 'Poczwórny wzmacniacz operacyjny', 'Texas Instruments', 'wzmacniacz', 'Popularny wzmacniacz operacyjny ogólnego zastosowania, 4 kanały.', 'https://www.ti.com/product/LM324', TRUE, @sys),
('LM393', 'Podwójny komparator', 'Texas Instruments', 'układ scalony', 'Komparator napięcia z wyjściem otwarty kolektor.', 'https://www.ti.com/product/LM393', TRUE, @sys),
('LM339', 'Poczwórny komparator', 'Texas Instruments', 'układ scalony', 'Komparator napięcia, 4 kanały.', 'https://www.ti.com/product/LM339', TRUE, @sys),
('TL074', 'Poczwórny wzmacniacz operacyjny JFET', 'Texas Instruments', 'wzmacniacz', 'Niskoszumowy wzmacniacz, częsty w sprzęcie audio i efektach.', 'https://www.ti.com/product/TL074', TRUE, @sys),
('OPA2134', 'Podwójny wzmacniacz operacyjny audio', 'Texas Instruments', 'wzmacniacz', 'Wzmacniacz audio wysokiej jakości.', 'https://www.ti.com/product/OPA2134', TRUE, @sys),
('NJM4558', 'Podwójny wzmacniacz operacyjny', 'Nisshinbo (JRC)', 'wzmacniacz', 'Klasyczny wzmacniacz w efektach gitarowych i sprzęcie audio.', NULL, TRUE, @sys),
-- wzmacniacze mocy audio
('TDA2030A', 'Wzmacniacz mocy audio 18 W', 'STMicroelectronics', 'wzmacniacz', 'Monolityczny wzmacniacz klasy AB, częsty w głośnikach komputerowych.', NULL, TRUE, @sys),
('TDA7294', 'Wzmacniacz mocy audio 100 W', 'STMicroelectronics', 'wzmacniacz', 'Wzmacniacz DMOS klasy AB.', NULL, TRUE, @sys),
('TDA7265', 'Stereofoniczny wzmacniacz mocy 25 W', 'STMicroelectronics', 'wzmacniacz', 'Wzmacniacz klasy AB do zestawów audio.', NULL, TRUE, @sys),
('LM3886', 'Wzmacniacz mocy audio 68 W', 'Texas Instruments', 'wzmacniacz', 'Wzmacniacz audio z zabezpieczeniami SPiKe.', 'https://www.ti.com/product/LM3886', TRUE, @sys),
('TPA3116D2', 'Wzmacniacz klasy D 2x50 W', 'Texas Instruments', 'wzmacniacz', 'Stereofoniczny wzmacniacz klasy D.', 'https://www.ti.com/product/TPA3116D2', TRUE, @sys),
('PAM8403', 'Wzmacniacz klasy D 2x3 W', 'Diodes Incorporated', 'wzmacniacz', 'Mały wzmacniacz do głośników przenośnych.', NULL, TRUE, @sys),
-- zasilanie
('LM7812', 'Stabilizator 12 V', 'STMicroelectronics', 'zasilanie', 'Liniowy stabilizator 12 V (seria 78xx).', NULL, TRUE, @sys),
('LM7905', 'Stabilizator -5 V', 'STMicroelectronics', 'zasilanie', 'Liniowy stabilizator napięcia ujemnego (seria 79xx).', NULL, TRUE, @sys),
('AMS1117-3.3', 'Stabilizator LDO 3,3 V', 'Advanced Monolithic Systems', 'zasilanie', 'Popularny stabilizator LDO 1 A na płytkach rozwojowych.', NULL, TRUE, @sys),
('LM2596', 'Przetwornica obniżająca 3 A', 'Texas Instruments', 'zasilanie', 'Impulsowy stabilizator step-down.', 'https://www.ti.com/product/LM2596', TRUE, @sys),
('MC34063A', 'Kontroler przetwornicy DC-DC', 'Texas Instruments', 'zasilanie', 'Uniwersalny kontroler step-up / step-down / inverter.', 'https://www.ti.com/product/MC34063A', TRUE, @sys),
('MT3608', 'Przetwornica podwyższająca', 'Aerosemi', 'zasilanie', 'Przetwornica step-up 2 A, częsta w powerbankach i modułach.', NULL, TRUE, @sys),
('TL431', 'Regulowane źródło napięcia odniesienia', 'Texas Instruments', 'zasilanie', 'Bocznikowy regulator, w niemal każdym zasilaczu impulsowym.', 'https://www.ti.com/product/TL431', TRUE, @sys),
('TP4056', 'Ładowarka Li-Ion 1 A', 'NanJing Top Power', 'zasilanie', 'Liniowa ładowarka jednego ogniwa, popularna w powerbankach.', NULL, TRUE, @sys),
('DW01A', 'Zabezpieczenie ogniwa Li-Ion', 'Fortune Semiconductor', 'zasilanie', 'Układ ochrony przed przeładowaniem i rozładowaniem ogniwa.', NULL, TRUE, @sys),
('PC817', 'Transoptor', 'Sharp', 'interfejs', 'Transoptor w sprzężeniu zwrotnym zasilaczy impulsowych.', NULL, TRUE, @sys),
-- tranzystory
('BC557', 'Tranzystor PNP', NULL, 'tranzystor', 'Tranzystor małej mocy ogólnego zastosowania.', NULL, TRUE, @sys),
('2N3906', 'Tranzystor PNP', NULL, 'tranzystor', 'Tranzystor małej mocy ogólnego zastosowania.', NULL, TRUE, @sys),
('BD139', 'Tranzystor NPN średniej mocy', NULL, 'tranzystor', 'Tranzystor 80 V, 1,5 A, częsty w stopniach wyjściowych audio.', NULL, TRUE, @sys),
('BD140', 'Tranzystor PNP średniej mocy', NULL, 'tranzystor', 'Komplementarna para dla BD139.', NULL, TRUE, @sys),
('TIP120', 'Tranzystor Darlington NPN', NULL, 'tranzystor', 'Tranzystor Darlingtona 60 V, 5 A.', NULL, TRUE, @sys),
('TIP31C', 'Tranzystor NPN mocy', NULL, 'tranzystor', 'Tranzystor mocy 100 V, 3 A.', NULL, TRUE, @sys),
('S8050', 'Tranzystor NPN', NULL, 'tranzystor', 'Popularny tranzystor SMD/THT w tanich urządzeniach.', NULL, TRUE, @sys),
('S8550', 'Tranzystor PNP', NULL, 'tranzystor', 'Komplementarna para dla S8050.', NULL, TRUE, @sys),
('MJE13003', 'Tranzystor NPN wysokonapięciowy', NULL, 'tranzystor', 'Tranzystor kluczujący w tanich ładowarkach i zasilaczach.', NULL, TRUE, @sys),
('2N7000', 'Tranzystor MOSFET N małej mocy', NULL, 'tranzystor', 'MOSFET 60 V, 200 mA, sterowany poziomem logicznym.', NULL, TRUE, @sys),
('IRFZ44N', 'Tranzystor MOSFET N', 'Infineon', 'tranzystor', 'MOSFET mocy 55 V, 49 A.', NULL, TRUE, @sys),
('IRLZ44N', 'Tranzystor MOSFET N (logic level)', 'Infineon', 'tranzystor', 'MOSFET mocy sterowany bezpośrednio z mikrokontrolera.', NULL, TRUE, @sys),
-- diody
('1N5819', 'Dioda Schottky 1 A', NULL, 'dioda', 'Dioda Schottky 40 V, częsta w przetwornicach.', NULL, TRUE, @sys),
('1N5408', 'Dioda prostownicza 3 A', NULL, 'dioda', 'Dioda 3 A, 1000 V.', NULL, TRUE, @sys),
('UF4007', 'Dioda szybka 1 A', NULL, 'dioda', 'Szybka dioda prostownicza 1000 V.', NULL, TRUE, @sys),
('1N4733A', 'Dioda Zenera 5,1 V', NULL, 'dioda', 'Dioda Zenera 1 W.', NULL, TRUE, @sys),
-- mikrokontrolery i SoC
('ESP8266EX', 'SoC Wi-Fi', 'Espressif', 'moduł radiowy', 'Mikrokontroler z Wi-Fi 2,4 GHz, w wielu gadżetach smart home.', 'https://www.espressif.com/en/products/socs/esp8266', TRUE, @sys),
('ESP32', 'SoC Wi-Fi + Bluetooth', 'Espressif', 'moduł radiowy', 'Dwurdzeniowy mikrokontroler z Wi-Fi i Bluetooth.', 'https://www.espressif.com/en/products/socs/esp32', TRUE, @sys),
('RP2040', 'Mikrokontroler (2x Cortex-M0+)', 'Raspberry Pi', 'mikrokontroler', 'Dwurdzeniowy MCU z PIO.', 'https://www.raspberrypi.com/products/rp2040/', TRUE, @sys),
('STM32F103C8T6', 'Mikrokontroler ARM Cortex-M3', 'STMicroelectronics', 'mikrokontroler', 'MCU 72 MHz, 64 KB Flash (płytka „Blue Pill”).', 'https://www.st.com/en/microcontrollers-microprocessors/stm32f103c8.html', TRUE, @sys),
('ATtiny85', 'Mikrokontroler AVR', 'Microchip', 'mikrokontroler', 'Mały 8-pinowy MCU 8-bit.', 'https://www.microchip.com/en-us/product/ATtiny85', TRUE, @sys),
('ATmega2560', 'Mikrokontroler AVR', 'Microchip', 'mikrokontroler', 'MCU 8-bit, 256 KB Flash (Arduino Mega, drukarki 3D).', 'https://www.microchip.com/en-us/product/ATmega2560', TRUE, @sys),
-- interfejsy
('CH340G', 'Konwerter USB-UART', 'WCH', 'interfejs', 'Tani konwerter USB-szeregowy w klonach Arduino.', NULL, TRUE, @sys),
('CP2102', 'Konwerter USB-UART', 'Silicon Labs', 'interfejs', 'Konwerter USB-szeregowy.', NULL, TRUE, @sys),
('FT232RL', 'Konwerter USB-UART', 'FTDI', 'interfejs', 'Konwerter USB-szeregowy.', NULL, TRUE, @sys),
('MAX232', 'Konwerter poziomów RS-232', 'Texas Instruments', 'interfejs', 'Konwerter TTL ↔ RS-232.', 'https://www.ti.com/product/MAX232', TRUE, @sys),
-- sterowniki
('ULN2003A', 'Zestaw 7 tranzystorów Darlingtona', 'Texas Instruments', 'układ scalony', 'Sterownik przekaźników, silników krokowych i LED.', 'https://www.ti.com/product/ULN2003A', TRUE, @sys),
('L293D', 'Podwójny mostek H', 'Texas Instruments', 'układ scalony', 'Sterownik silników DC 600 mA na kanał.', 'https://www.ti.com/product/L293D', TRUE, @sys),
('L298N', 'Podwójny mostek H 2 A', 'STMicroelectronics', 'układ scalony', 'Sterownik silników DC i krokowych.', NULL, TRUE, @sys),
('A4988', 'Sterownik silnika krokowego', 'Allegro MicroSystems', 'układ scalony', 'Sterownik krokowy z mikrokrokiem, popularny w drukarkach 3D.', NULL, TRUE, @sys),
('MAX7219', 'Sterownik wyświetlaczy LED', 'Analog Devices', 'układ scalony', 'Sterownik matryc LED i wyświetlaczy 7-segmentowych.', NULL, TRUE, @sys),
-- logika
('SN74HC595', 'Rejestr przesuwny 8-bit', 'Texas Instruments', 'układ scalony', 'Rejestr szeregowo-równoległy do rozszerzania wyjść.', 'https://www.ti.com/product/SN74HC595', TRUE, @sys),
('SN74HC00', 'Poczwórna bramka NAND', 'Texas Instruments', 'układ scalony', 'Bramki logiczne CMOS.', 'https://www.ti.com/product/SN74HC00', TRUE, @sys),
('CD4017B', 'Licznik dekadowy', 'Texas Instruments', 'układ scalony', 'Licznik Johnsona z 10 wyjściami.', 'https://www.ti.com/product/CD4017B', TRUE, @sys),
-- pamięci
('24C02', 'EEPROM I2C 2 kbit', NULL, 'pamięć', 'Szeregowa pamięć EEPROM, częsta w RAM-ach, monitorach i sprzęcie RTV.', NULL, TRUE, @sys),
-- czujniki i peryferia
('DS3231', 'Zegar RTC z kompensacją temperatury', 'Analog Devices', 'układ scalony', 'Precyzyjny zegar czasu rzeczywistego I2C.', NULL, TRUE, @sys),
('DS18B20', 'Czujnik temperatury 1-Wire', 'Analog Devices', 'czujnik', 'Cyfrowy termometr.', NULL, TRUE, @sys),
('MPU-6050', 'Akcelerometr + żyroskop', 'TDK InvenSense', 'czujnik', '6-osiowy czujnik ruchu I2C.', NULL, TRUE, @sys),
('BME280', 'Czujnik temperatury, wilgotności i ciśnienia', 'Bosch', 'czujnik', 'Czujnik środowiskowy I2C/SPI.', NULL, TRUE, @sys),
('ADS1115', 'Przetwornik ADC 16-bit', 'Texas Instruments', 'układ scalony', '4-kanałowy przetwornik analogowo-cyfrowy I2C.', 'https://www.ti.com/product/ADS1115', TRUE, @sys);

-- Komponenty z urządzeń poniżej
INSERT INTO components (part_number, name, manufacturer, category, description, manufacturer_doc_url, is_verified, created_by) VALUES
('nRF52832', 'SoC Bluetooth LE', 'Nordic Semiconductor', 'mikrokontroler', 'Cortex-M4F z radiem Bluetooth Low Energy.', NULL, TRUE, @sys),
('BMA421', 'Akcelerometr 3-osiowy', 'Bosch', 'czujnik', 'Akcelerometr MEMS do urządzeń noszonych.', NULL, TRUE, @sys),
('HRS3300', 'Czujnik tętna', 'TianYiHeXin', 'czujnik', 'Optyczny czujnik pulsu (PPG) do zegarków i opasek.', NULL, TRUE, @sys),
('SGM40561', 'Ładowarka Li-Ion', 'SG Micro', 'zasilanie', 'Liniowa ładowarka jednego ogniwa Li-Ion/Li-Po.', 'https://www.sg-micro.com/product/SGM40561', TRUE, @sys),
('CST816S', 'Kontroler dotyku', 'Hynitron', 'interfejs', 'Kontroler pojemnościowego panelu dotykowego I2C.', NULL, TRUE, @sys),
('SGM2036', 'Stabilizator LDO', 'SG Micro', 'zasilanie', 'Niskoszumowy stabilizator LDO.', NULL, TRUE, @sys),
('ESP32-PICO-D4', 'SiP ESP32', 'Espressif', 'moduł radiowy', 'ESP32 z 4 MB Flash i kwarcem w jednej obudowie.', NULL, TRUE, @sys),
('PCF8563', 'Zegar RTC', 'NXP', 'układ scalony', 'Niskoprądowy zegar czasu rzeczywistego I2C.', NULL, TRUE, @sys),
('BMA423', 'Akcelerometr 3-osiowy', 'Bosch', 'czujnik', 'Akcelerometr z licznikiem kroków i rozpoznawaniem gestów.', NULL, TRUE, @sys),
('CP2104', 'Konwerter USB-UART', 'Silicon Labs', 'interfejs', 'Mostek USB-UART z wbudowanym stabilizatorem.', NULL, TRUE, @sys),
('ME6211C33M5G-N', 'Stabilizator LDO 3,3 V', 'Microne', 'zasilanie', 'Stabilizator LDO 3,3 V w SOT-23-5.', NULL, TRUE, @sys),
('SM7225', 'SoC Snapdragon 750G', 'Qualcomm', 'procesor', 'Mobilny SoC 5G, ośmiordzeniowy.', NULL, TRUE, @sys),
('PM6350', 'PMIC', 'Qualcomm', 'zasilanie', 'Główny układ zasilania platform SM6350/SM7225.', NULL, TRUE, @sys),
('PM7250B', 'PMIC z ładowarką', 'Qualcomm', 'zasilanie', 'Zarządzanie zasilaniem z ładowarką i fuel gauge.', NULL, TRUE, @sys),
('WCN3988', 'Układ Wi-Fi + Bluetooth', 'Qualcomm', 'moduł radiowy', 'Wi-Fi 5 i Bluetooth dla smartfonów Snapdragon.', NULL, TRUE, @sys),
('LSM6DSOQTR', 'IMU 6-osiowy', 'STMicroelectronics', 'czujnik', 'Akcelerometr i żyroskop MEMS.', NULL, TRUE, @sys),
('KM2V8001CM-B707', 'Pamięć uMCP', 'Samsung', 'pamięć', 'Pakiet LPDDR4X + Flash UFS dla smartfonów.', NULL, TRUE, @sys),
('QCM6490', 'SoC Qualcomm QCM6490', 'Qualcomm', 'procesor', 'Ośmiordzeniowy SoC 5G o długim wsparciu.', NULL, TRUE, @sys),
('PM7325', 'PMIC', 'Qualcomm', 'zasilanie', 'Główny układ zasilania platform SM7325/QCM6490.', NULL, TRUE, @sys),
('WCN6750', 'Układ Wi-Fi 6E + Bluetooth', 'Qualcomm', 'moduł radiowy', 'Wi-Fi 6E i Bluetooth 5.2.', NULL, TRUE, @sys),
('BD71837MWV', 'PMIC', 'ROHM', 'zasilanie', 'Zarządzanie zasilaniem dla procesorów i.MX 8M.', NULL, TRUE, @sys),
('BQ25895', 'Ładowarka Li-Ion 5 A', 'Texas Instruments', 'zasilanie', 'Impulsowa ładowarka jednoogniwowa z szybkim ładowaniem.', 'https://www.ti.com/product/BQ25895', TRUE, @sys),
('MAX17055', 'Wskaźnik naładowania baterii', 'Analog Devices', 'zasilanie', 'Niskoprądowy fuel gauge jednego ogniwa.', NULL, TRUE, @sys),
('TPS65982', 'Kontroler USB-C PD', 'Texas Instruments', 'interfejs', 'Kontroler USB Type-C i Power Delivery z kluczami zasilania.', 'https://www.ti.com/product/TPS65982', TRUE, @sys),
('WM8962', 'Kodek audio', 'Cirrus Logic', 'audio', 'Stereofoniczny kodek ze wzmacniaczami słuchawkowymi i głośnikowymi.', NULL, TRUE, @sys),
('88F6820', 'SoC Armada 385', 'Marvell', 'procesor', 'Dwurdzeniowy ARMv7 1,6 GHz do routerów i NAS.', NULL, TRUE, @sys),
('88E6176', 'Switch Gigabit Ethernet', 'Marvell', 'interfejs', 'Zarządzalny przełącznik Ethernet.', NULL, TRUE, @sys),
('88E1514', 'PHY Gigabit Ethernet', 'Marvell', 'interfejs', 'Jednoportowy układ warstwy fizycznej Ethernet.', NULL, TRUE, @sys),
('STM32F030R8T6', 'Mikrokontroler ARM Cortex-M0', 'STMicroelectronics', 'mikrokontroler', 'Tani MCU 32-bit, 64 KB Flash.', NULL, TRUE, @sys),
('ATSHA204A', 'Układ kryptograficzny', 'Microchip', 'układ scalony', 'Uwierzytelnianie SHA-256 z bezpiecznym przechowywaniem kluczy.', NULL, TRUE, @sys),
('S25FL164K0XMFI011', 'Pamięć Flash SPI 64 Mbit', 'Infineon (Cypress)', 'pamięć', 'Szeregowa pamięć NOR Flash.', NULL, TRUE, @sys),
('QCA9558', 'SoC routera z Wi-Fi', 'Qualcomm Atheros', 'procesor', 'MIPS 74Kc 720 MHz z radiem 2,4 GHz 3x3 802.11n.', NULL, TRUE, @sys),
('QCA9880', 'Układ Wi-Fi 802.11ac', 'Qualcomm Atheros', 'moduł radiowy', 'Radio 5 GHz 3x3 przez PCIe.', NULL, TRUE, @sys),
('AR8327N', 'Switch Gigabit Ethernet', 'Qualcomm Atheros', 'interfejs', '7-portowy przełącznik Ethernet do routerów.', NULL, TRUE, @sys),
('W25Q128', 'Pamięć Flash SPI 128 Mbit', 'Winbond', 'pamięć', 'Szeregowa pamięć NOR Flash 16 MB.', NULL, TRUE, @sys),
('QCA9533', 'SoC routera z Wi-Fi', 'Qualcomm Atheros', 'procesor', 'MIPS 24Kc z radiem 2,4 GHz 802.11n i switchem.', NULL, TRUE, @sys),
('MX25L3206E', 'Pamięć Flash SPI 32 Mbit', 'Macronix', 'pamięć', 'Szeregowa pamięć NOR Flash 4 MB.', NULL, TRUE, @sys),
('A3S56D40GTP-50L', 'Pamięć DDR 256 Mbit', 'Zentel', 'pamięć', 'DDR SDRAM 32 MB w TSOP.', NULL, TRUE, @sys),
('AR9331', 'SoC routera z Wi-Fi', 'Qualcomm Atheros', 'procesor', 'MIPS 24K 400 MHz z radiem 802.11n 1x1.', NULL, TRUE, @sys),
('BCM5352E', 'SoC routera', 'Broadcom', 'procesor', 'MIPS 200 MHz z MAC 802.11g i switchem.', NULL, TRUE, @sys),
('BCM2050', 'Radio 2,4 GHz', 'Broadcom', 'moduł radiowy', 'Transceiver dla MAC Wi-Fi 802.11b/g Broadcom.', NULL, TRUE, @sys),
('TE28F320C3BD90', 'Pamięć Flash NOR 32 Mbit', 'Intel', 'pamięć', 'Równoległa pamięć Flash 4 MB.', NULL, TRUE, @sys),
('HY5DU281622ET-J', 'Pamięć DDR 128 Mbit', 'Hynix', 'pamięć', 'DDR SDRAM 16 MB w TSOP.', NULL, TRUE, @sys),
('RK3566', 'SoC ARM (4x Cortex-A55)', 'Rockchip', 'procesor', 'Czterordzeniowy SoC z GPU Mali-G52 i kontrolerem e-ink.', 'https://www.rock-chips.com/a/en/products/RK35_Series/2021/0113/1274.html', TRUE, @sys),
('RK817', 'PMIC z kodekiem audio', 'Rockchip', 'zasilanie', 'Zarządzanie zasilaniem z ładowarką dla SoC Rockchip.', NULL, TRUE, @sys),
('TPS65185', 'Zasilacz wyświetlaczy e-ink', 'Texas Instruments', 'zasilanie', 'Generuje napięcia dodatnie i ujemne dla matryc e-papieru.', 'https://www.ti.com/product/TPS65185', TRUE, @sys),
('AW-CM256SM', 'Moduł Wi-Fi + Bluetooth', 'AzureWave', 'moduł radiowy', 'Wi-Fi 5 i Bluetooth 5.0 przez SDIO.', NULL, TRUE, @sys),
('ESP32-WROVER', 'Moduł ESP32 z PSRAM', 'Espressif', 'moduł radiowy', 'Moduł Wi-Fi + Bluetooth z Flash i PSRAM.', 'https://www.espressif.com/en/products/modules/esp32', TRUE, @sys),
('PAM8304A', 'Wzmacniacz klasy D 3 W', 'Diodes Incorporated', 'wzmacniacz', 'Monofoniczny wzmacniacz audio.', NULL, TRUE, @sys),
('XC6802A42XMR', 'Ładowarka Li-Ion', 'Torex', 'zasilanie', 'Liniowa ładowarka jednego ogniwa 4,2 V.', NULL, TRUE, @sys),
('PMW3360DM-T2QU', 'Czujnik optyczny myszy', 'PixArt', 'czujnik', 'Wydajny czujnik ruchu do myszy i trackballi, do 12000 CPI.', NULL, TRUE, @sys),
('ADNS-5050', 'Czujnik optyczny myszy', 'Avago (Broadcom)', 'czujnik', 'Prosty czujnik ruchu do myszy, wycofany z produkcji.', NULL, TRUE, @sys),
('AP2202K-3.3', 'Stabilizator LDO 3,3 V 150 mA', 'Diodes Incorporated', 'zasilanie', 'Stabilizator LDO w SOT-23-5.', NULL, TRUE, @sys),
('AP2204K-1.8', 'Stabilizator LDO 1,8 V 150 mA', 'Diodes Incorporated', 'zasilanie', 'Stabilizator LDO w SOT-23-5.', NULL, TRUE, @sys),
('IP4220CZ6', 'Ochrona ESD USB', 'Nexperia', 'dioda', 'Dwukanałowa ochrona ESD linii USB 2.0.', 'https://www.nexperia.com/product/IP4220CZ6', TRUE, @sys),
('USB7206C', 'Kontroler huba USB 3.2 Gen 2', 'Microchip', 'interfejs', 'Sześcioportowy hub USB 10 Gb/s.', 'https://www.microchip.com/en-us/product/usb7206c', TRUE, @sys),
('PTN5110', 'Kontroler USB-C PD (TCPC)', 'NXP', 'interfejs', 'PHY USB Power Delivery sterowany przez I2C.', 'https://www.nxp.com/products/interfaces/usb-interfaces/usb-pd-tcpc-phy-ic:PTN5110', TRUE, @sys),
('W25Q16JV', 'Pamięć Flash SPI 16 Mbit', 'Winbond', 'pamięć', 'Szeregowa pamięć NOR Flash 2 MB, częsta przy RP2040.', NULL, TRUE, @sys),
('W25Q32JV', 'Pamięć Flash SPI 32 Mbit', 'Winbond', 'pamięć', 'Szeregowa pamięć NOR Flash 4 MB.', NULL, TRUE, @sys),
('TLV62585', 'Przetwornica step-down 3 A', 'Texas Instruments', 'zasilanie', 'Synchroniczna przetwornica obniżająca.', 'https://www.ti.com/product/TLV62585', TRUE, @sys),
('LP5907', 'Stabilizator LDO 250 mA', 'Texas Instruments', 'zasilanie', 'Niskoszumowy stabilizator LDO.', 'https://www.ti.com/product/LP5907', TRUE, @sys),
('AT90USB646', 'Mikrokontroler AVR z USB', 'Microchip', 'mikrokontroler', 'MCU 8-bit, 64 KB Flash, sprzętowe USB.', 'https://www.microchip.com/en-us/product/at90usb646', TRUE, @sys),
('AP22811', 'Przełącznik zasilania USB', 'Diodes Incorporated', 'zasilanie', 'Przełącznik high-side 2 A z ograniczeniem prądu.', NULL, TRUE, @sys),
('USBLC6-2SC6', 'Ochrona ESD USB', 'STMicroelectronics', 'dioda', 'Matryca diod ESD dla linii USB i VBUS.', 'https://www.st.com/en/protections-and-emi-filters/usblc6-2.html', TRUE, @sys),
('MCP23018', 'Ekspander I/O 16-bit I2C', 'Microchip', 'interfejs', 'Ekspander portów z wyjściami open-drain.', 'https://www.microchip.com/en-us/product/mcp23018', TRUE, @sys),
('AP2553W6', 'Przełącznik zasilania z limitem prądu', 'Diodes Incorporated', 'zasilanie', 'Zabezpieczenie portów USB.', NULL, TRUE, @sys),
('CM1213A-02SO', 'Ochrona ESD 2-kanałowa', 'onsemi', 'dioda', 'Matryca diod ESD dla linii USB.', NULL, TRUE, @sys),
('MK22FN512VLH12', 'Mikrokontroler Kinetis K22', 'NXP', 'mikrokontroler', 'Cortex-M4 120 MHz, 512 KB Flash, USB.', 'https://www.nxp.com/part/MK22FN512VLH12', TRUE, @sys),
('MKL03Z32VFK4', 'Mikrokontroler Kinetis KL03', 'NXP', 'mikrokontroler', 'Mały Cortex-M0+ 48 MHz, 32 KB Flash.', NULL, TRUE, @sys),
('IS31FL3731', 'Sterownik matrycy 144 LED', 'Lumissil (ISSI)', 'układ scalony', 'Sterownik LED z PWM każdej diody, I2C.', 'https://www.lumissil.com/productsdetail/IS31FL3731.html', TRUE, @sys),
('CAT24C256', 'EEPROM I2C 256 kbit', 'onsemi', 'pamięć', 'Szeregowa pamięć EEPROM 32 KB.', 'https://www.onsemi.com/products/timing-logic-memory/memory/eeprom-memory/cat24c256', TRUE, @sys),
('AZ1117E', 'Stabilizator LDO 1 A', 'Diodes Incorporated', 'zasilanie', 'Odpowiednik popularnego 1117, wycofany z produkcji.', NULL, TRUE, @sys),
('TPS61185', 'Sterownik LED podświetlenia', 'Texas Instruments', 'zasilanie', 'Sześciokanałowy sterownik LED z przetwornicą boost.', 'https://www.ti.com/product/TPS61185', TRUE, @sys),
('MCP1700-3302E', 'Stabilizator LDO 3,3 V 250 mA', 'Microchip', 'zasilanie', 'LDO o bardzo niskim prądzie spoczynkowym.', 'https://www.microchip.com/en-us/product/mcp1700', TRUE, @sys),
('SN74LV1T34', 'Bufor z translacją poziomów', 'Texas Instruments', 'układ scalony', 'Pojedynczy bufor, np. do sterowania LED RGB z logiki 3,3 V.', 'https://www.ti.com/product/SN74LV1T34', TRUE, @sys),
('SH1106', 'Sterownik OLED 132x64', 'Sino Wealth', 'układ scalony', 'Sterownik monochromatycznych wyświetlaczy OLED.', NULL, TRUE, @sys),
('PAM8302', 'Wzmacniacz klasy D 2,5 W', 'Diodes Incorporated', 'wzmacniacz', 'Monofoniczny wzmacniacz do małego głośnika.', NULL, TRUE, @sys),
('NCP115ASN330T2G', 'Stabilizator LDO 3,3 V 300 mA', 'onsemi', 'zasilanie', 'Niskoszumowy LDO w TSOP-5.', 'https://www.onsemi.com/products/power-management/linear-regulators-ldo/ncp115', TRUE, @sys),
('TLV73333P', 'Stabilizator LDO 3,3 V 300 mA', 'Texas Instruments', 'zasilanie', 'LDO z aktywnym rozładowaniem wyjścia.', 'https://www.ti.com/product/TLV733P', TRUE, @sys),
('ECMF02-4CMX8', 'Filtr EMI i ochrona ESD USB', 'STMicroelectronics', 'dioda', 'Filtr common-mode z ochroną ESD, wycofany z produkcji.', 'https://www.st.com/en/protections-and-emi-filters/ecmf02-4cmx8.html', TRUE, @sys),
('2SC1815', 'Tranzystor NPN małej mocy', 'Toshiba', 'tranzystor', 'Popularny niskoszumny tranzystor w stopniach audio.', NULL, TRUE, @sys),
('NJM2068', 'Podwójny wzmacniacz operacyjny audio', 'Nisshinbo (JRC)', 'wzmacniacz', 'Niskoszumny wzmacniacz do przedwzmacniaczy.', 'https://www.nisshinbo-microdevices.co.jp/en/products/operational-amplifier/spec/?product=njm2068', TRUE, @sys),
('NJM4556A', 'Podwójny wzmacniacz operacyjny dużej wydajności prądowej', 'Nisshinbo (JRC)', 'wzmacniacz', 'Bezpośrednio steruje słuchawkami.', 'https://www.nisshinbo-microdevices.co.jp/en/products/operational-amplifier/spec/?product=njm4556a', TRUE, @sys),
('LM7912', 'Stabilizator -12 V', 'Texas Instruments', 'zasilanie', 'Liniowy stabilizator napięcia ujemnego (seria 79xx).', 'https://www.ti.com/product/LM7912', TRUE, @sys),
('PCM3060', 'Kodek audio stereo 24-bit', 'Texas Instruments', 'audio', 'Przetworniki A/C i C/A 24-bit.', 'https://www.ti.com/product/PCM3060', TRUE, @sys),
('OPA1688', 'Podwójny wzmacniacz operacyjny audio', 'Texas Instruments', 'wzmacniacz', 'Niskoszumny wzmacniacz rail-to-rail.', 'https://www.ti.com/product/OPA1688', TRUE, @sys),
('LM2735', 'Przetwornica podwyższająca', 'Texas Instruments', 'zasilanie', 'Regulator boost/SEPIC z wbudowanym kluczem.', 'https://www.ti.com/product/LM2735', TRUE, @sys),
('SN74AHC14', 'Sześć inwerterów Schmitta', 'Texas Instruments', 'układ scalony', 'Bramki NOT z wejściami Schmitta, generatory i kształtowanie sygnału.', 'https://www.ti.com/product/SN74AHC14', TRUE, @sys),
('TPA6111A2', 'Wzmacniacz słuchawkowy stereo', 'Texas Instruments', 'audio', 'Wzmacniacz słuchawkowy 150 mW.', 'https://www.ti.com/product/TPA6111A2', TRUE, @sys),
('TPS61071', 'Przetwornica podwyższająca', 'Texas Instruments', 'zasilanie', 'Synchroniczna przetwornica boost do zasilania z baterii.', 'https://www.ti.com/product/TPS61071', TRUE, @sys),
('2SC4617', 'Tranzystor NPN SMD', 'ROHM', 'tranzystor', 'Miniaturowy tranzystor ogólnego przeznaczenia.', 'https://www.rohm.com/products/transistors/bipolar-transistors/small-signal/single/2sc4617-product', TRUE, @sys),
('PT2399', 'Układ echa audio', 'Princeton Technology', 'audio', 'Cyfrowe echo z wbudowaną pamięcią, popularne w efektach delay.', NULL, TRUE, @sys),
('MSP430G2231', 'Mikrokontroler 16-bit', 'Texas Instruments', 'mikrokontroler', 'Energooszczędny MCU MSP430, 2 KB Flash.', 'https://www.ti.com/product/MSP430G2231', TRUE, @sys),
('BES2300YP', 'SoC audio Bluetooth', 'Bestechnic', 'moduł radiowy', 'SoC do słuchawek TWS z ANC.', NULL, TRUE, @sys),
('SY8821', 'Przetwornica impulsowa', 'Silergy', 'zasilanie', 'Układ zasilania w etui ładującym słuchawek.', NULL, TRUE, @sys),
('CH342K', 'Podwójny konwerter USB-UART', 'WCH', 'interfejs', 'USB na dwa porty szeregowe.', NULL, TRUE, @sys),
('STM32F405RGT6', 'Mikrokontroler ARM Cortex-M4F', 'STMicroelectronics', 'mikrokontroler', '1 MB Flash, do cyfrowego przetwarzania sygnałów.', NULL, TRUE, @sys),
('WM8731', 'Kodek audio stereo', 'Cirrus Logic', 'audio', 'Kodek 24-bit z wyjściem słuchawkowym.', NULL, TRUE, @sys),
('MCP6004', 'Poczwórny wzmacniacz operacyjny rail-to-rail', 'Microchip', 'wzmacniacz', 'Niskonapięciowy wzmacniacz operacyjny.', NULL, TRUE, @sys),
('LM1117DT-3.3', 'Stabilizator LDO 3,3 V', 'Texas Instruments', 'zasilanie', 'Stabilizator LDO 800 mA.', 'https://www.ti.com/product/LM1117', TRUE, @sys),
('STM32F373CCT6', 'Mikrokontroler ARM Cortex-M4F', 'STMicroelectronics', 'mikrokontroler', '256 KB Flash, przetworniki sigma-delta.', NULL, TRUE, @sys),
('PCM5100A', 'Przetwornik C/A audio stereo', 'Texas Instruments', 'audio', 'DAC 32-bit z I2S.', 'https://www.ti.com/product/PCM5100A', TRUE, @sys),
('TLC59281', '16-kanałowy sterownik LED', 'Texas Instruments', 'układ scalony', 'Sterownik LED ze źródłami prądowymi.', 'https://www.ti.com/product/TLC59281', TRUE, @sys),
('LD2981ABU33', 'Stabilizator LDO 3,3 V', 'STMicroelectronics', 'zasilanie', 'Niskoszumowy LDO 100 mA.', NULL, TRUE, @sys),
('OPA2132', 'Podwójny wzmacniacz operacyjny FET', 'Texas Instruments', 'wzmacniacz', 'Precyzyjny wzmacniacz popularny w wzmacniaczach słuchawkowych.', 'https://www.ti.com/product/OPA2132', TRUE, @sys),
('TDA2003', 'Wzmacniacz mocy audio 10 W', 'STMicroelectronics', 'wzmacniacz', 'Wzmacniacz w radiach samochodowych i małych wzmacniaczach.', NULL, TRUE, @sys),
('TIP142', 'Tranzystor Darlington NPN mocy', 'STMicroelectronics', 'tranzystor', 'Darlington 10 A w stopniach końcowych wzmacniaczy.', NULL, TRUE, @sys),
('TIP147', 'Tranzystor Darlington PNP mocy', 'STMicroelectronics', 'tranzystor', 'Para komplementarna dla TIP142.', NULL, TRUE, @sys),
('BC639', 'Tranzystor NPN średniej mocy', 'onsemi', 'tranzystor', '1 A, 80 V, driver w stopniach wzmacniaczy.', 'https://www.onsemi.com/products/discrete-power-modules/general-purpose-and-low-vcesat-transistors/bc639', TRUE, @sys),
('BC640', 'Tranzystor PNP średniej mocy', 'onsemi', 'tranzystor', 'Para komplementarna dla BC639.', 'https://www.onsemi.com/products/discrete-power-modules/general-purpose-and-low-vcesat-transistors/bc640', TRUE, @sys),
('1N5404', 'Dioda prostownicza 3 A', 'onsemi', 'dioda', 'Dioda 3 A, 400 V do zasilaczy.', NULL, TRUE, @sys);

-- Urządzenia z publiczną dokumentacją
INSERT INTO devices (manufacturer, model, category, description, manufacturer_doc_url, is_verified, created_by) VALUES
('PINE64', 'PineTime', 'smartwatch', 'Otwarty smartwatch na nRF52832 z pulsometrem, akcelerometrem i ekranem dotykowym. Publiczny schemat.', 'https://wiki.pine64.org/wiki/PineTime', TRUE, @sys),
('SQFMI', 'Watchy v2.0', 'smartwatch', 'Otwarty zegarek z ekranem e-papierowym na ESP32. Schematy na GitHubie.', 'https://watchy.sqfmi.com/docs/hardware', TRUE, @sys),
('Fairphone', 'Fairphone 4', 'telefon', 'Modułowy smartfon łatwy w naprawie. Producent opublikował schematy płyty głównej.', 'https://www.fairphone.com/wp-content/uploads/2022/09/FP4_Information-for-repairers-and-recyclers.pdf', TRUE, @sys),
('Fairphone', 'Fairphone 5', 'telefon', 'Modułowy smartfon na QCM6490. Producent opublikował pełne schematy.', 'https://www.fairphone.com/wp-content/uploads/2023/12/Fairphone-5-Information-on-how-to-repair-and-recycle.pdf', TRUE, @sys),
('Purism', 'Librem 5', 'telefon', 'Smartfon z Linuksem na i.MX8M Quad. Schematy i BOM publicznie dostępne.', 'https://source.puri.sm/Librem5/l5-schematic', TRUE, @sys),
('CZ.NIC', 'Turris Omnia', 'router', 'Otwarty router na Marvell Armada 385 z publicznymi schematami.', 'https://docs.turris.cz/hw/omnia/omnia/', TRUE, @sys),
('TP-Link', 'Archer C7 v2', 'router', 'Popularny router AC1750 na QCA9558, opisany w OpenWrt.', 'https://openwrt.org/toh/tp-link/archer_c7', TRUE, @sys),
('TP-Link', 'TL-WR841N v9', 'router', 'Bardzo popularny tani router N300 na QCA9533, opisany w OpenWrt.', 'https://openwrt.org/toh/tp-link/tl-wr841nd', TRUE, @sys),
('GL.iNet', 'GL-AR150', 'router', 'Miniaturowy router podróżny na AR9331, fabrycznie z OpenWrt.', 'https://openwrt.org/toh/gl.inet/gl-ar150', TRUE, @sys),
('Linksys', 'WRT54GL v1.1', 'router', 'Klasyczny router 802.11g na BCM5352, legenda alternatywnych firmware''ów.', 'https://openwrt.org/toh/linksys/wrt54g', TRUE, @sys),
('PINE64', 'PineNote', 'czytnik e-book', 'Otwarty tablet z ekranem e-ink 10,3" na RK3566. Publiczny schemat płyty.', 'https://wiki.pine64.org/wiki/PineNote', TRUE, @sys),
('Hardkernel', 'ODROID-GO', 'konsola', 'Przenośna konsola retro na ESP32-WROVER z publicznym schematem.', 'https://github.com/hardkernel/ODROID-GO', TRUE, @sys),
('Ploopy', 'Classic Trackball rev1', 'trackball', 'Otwarty trackball z firmware QMK i czujnikiem PixArt.', 'https://github.com/ploopyco/classic-trackball', TRUE, @sys),
('Ploopy', 'Mouse (RP2040)', 'mysz', 'Otwarta mysz USB z firmware QMK i czujnikiem PMW3360.', 'https://github.com/ploopyco/mouse', TRUE, @sys),
('Ploopy', 'Thumb Trackball (RP2040)', 'trackball', 'Trackball obsługiwany kciukiem, otwarte PCB i firmware QMK.', 'https://github.com/ploopyco/thumb-trackball', TRUE, @sys),
('Ploopy', 'Adept Trackball', 'trackball', 'Symetryczny trackball z sześcioma przyciskami na RP2040.', 'https://github.com/ploopyco/adept-trackball', TRUE, @sys),
('Ploopy', 'Nano Trackball', 'trackball', 'Minimalistyczny trackball bez przycisków.', 'https://github.com/ploopyco/nano-trackball', TRUE, @sys),
('System76', 'Launch (PCB rev 3.2)', 'klawiatura', 'Mechaniczna klawiatura z otwartym PCB i wbudowanym hubem USB.', 'https://github.com/system76/launch/tree/master/pcb', TRUE, @sys),
('System76', 'Launch Lite', 'klawiatura', 'Uproszczona klawiatura Launch bez huba USB, otwarte PCB w KiCad.', 'https://github.com/system76/launch/tree/master/pcb-lite', TRUE, @sys),
('ZSA', 'ErgoDox EZ', 'klawiatura', 'Dzielona ergonomiczna klawiatura mechaniczna.', 'https://github.com/zsa/docs', TRUE, @sys),
('Ultimate Gadget Laboratories', 'UHK60 v1', 'klawiatura', 'Dzielona klawiatura mechaniczna z MCU NXP Kinetis w każdej połówce.', 'https://github.com/UltimateHackingKeyboard/uhk60v1-electronics', TRUE, @sys),
('MNT Research', 'Reform Keyboard 2.0', 'klawiatura', 'Niskoprofilowa klawiatura z laptopa MNT Reform, też jako samodzielna klawiatura USB.', 'https://source.mnt.re/reform/reform/-/tree/main/reform2-keyboard-pcb', TRUE, @sys),
('MNT Research', 'Reform Keyboard 4.0', 'klawiatura', 'Czwarta wersja klawiatury MNT Reform na RP2040.', 'https://source.mnt.re/reform/reform/-/tree/main/reform2-keyboard4-pcb', TRUE, @sys),
('Adafruit', 'MacroPad RP2040', 'klawiatura', 'Programowalny 12-klawiszowy makropad z enkoderem i OLED.', 'https://github.com/adafruit/Adafruit-MacroPad-RP2040-PCB', TRUE, @sys),
('Pimoroni', 'Keybow 2040', 'klawiatura', '16-klawiszowy makropad z podświetleniem RGB.', 'https://cdn.shopify.com/s/files/1/0174/1800/files/keybow_2040_schematic.pdf?v=1629994431', TRUE, @sys),
('jfedor2', 'Flatbox rev4.1', 'kontroler do gier', 'Niskoprofilowy kontroler typu hitbox z firmware GP2040-CE.', 'https://github.com/jfedor2/flatbox/tree/master/hardware-rev4.1', TRUE, @sys),
('Ibanez', 'Tube Screamer TS808', 'efekt gitarowy', 'Klasyczny overdrive gitarowy z diodami w pętli sprzężenia wzmacniacza operacyjnego.', 'https://www.electrosmash.com/posts/tube-screamer-analysis/', TRUE, @sys),
('NwAvGuy', 'Objective2 (O2)', 'wzmacniacz słuchawkowy', 'Otwarty projekt przenośnego wzmacniacza słuchawkowego na wzmacniaczach operacyjnych.', 'https://nwavguy.blogspot.com/2011/08/o2-details.html', TRUE, @sys),
('Ploopy', 'Headphones (płytka Gould R1)', 'słuchawki', 'Otwarte słuchawki drukowane w 3D z płytką DAC/wzmacniacz USB na RP2040.', 'https://github.com/ploopyco/headphones', TRUE, @sys),
('Korg', 'monotron', 'syntezator', 'Kieszonkowy analogowy syntezator z klawiaturą wstęgową i filtrem MS-20. Producent publikuje schemat.', 'https://www.korg.com/download/global/monotron_schematic/monotron_sch.pdf', TRUE, @sys),
('Korg', 'monotron DELAY', 'syntezator', 'Kieszonkowy analogowy syntezator z analogowym echem. Producent publikuje schemat.', 'https://www.korg.com/download/global/monotron_delay_schematic/monotron_DELAY_sch.pdf', TRUE, @sys),
('Korg', 'monotron DUO', 'syntezator', 'Kieszonkowy syntezator z dwoma oscylatorami i filtrem MS-20. Producent publikuje schemat.', 'https://www.korg.com/download/global/monotron_duo_schematic/monotron_DUO_sch.pdf', TRUE, @sys),
('PINE64', 'PineBuds Pro', 'słuchawki', 'Bezprzewodowe słuchawki douszne z ANC i otwartym firmware. Schematy słuchawek i etui.', 'https://files.pine64.org/doc/PineBudsPro/PineBuds%20Pro%20mainboard%20schematic-20220817.pdf', TRUE, @sys),
('Mutable Instruments', 'Clouds', 'syntezator', 'Otwarty moduł Eurorack do granularnej obróbki dźwięku na STM32.', 'https://github.com/pichenettes/eurorack/tree/master/clouds/hardware_design', TRUE, @sys),
('Mutable Instruments', 'Plaits', 'syntezator', 'Otwarty moduł Eurorack, cyfrowe źródło dźwięku z wieloma modelami syntezy.', 'https://github.com/pichenettes/eurorack/tree/master/plaits/hardware_design', TRUE, @sys),
('Bastl Instruments', 'Kastle', 'syntezator', 'Miniaturowy otwarty syntezator na bateriach, na dwóch ATtiny85.', 'https://github.com/bastl-instruments/kastle', TRUE, @sys),
('Tangent', 'CMoy', 'wzmacniacz słuchawkowy', 'Popularny otwarty projekt kieszonkowego wzmacniacza słuchawkowego na baterię 9 V.', 'https://tangentsoft.com/audio/cmoy/misc/cmoy-tangent-sch.pdf', TRUE, @sys),
('Velleman', 'K4001', 'wzmacniacz', 'Zestaw do montażu: monofoniczny wzmacniacz 7 W na TDA2003.', 'https://cdn.velleman.eu/downloads/0/illustrated/illustrated_assembly_manual_k4001.pdf', TRUE, @sys),
('Velleman', 'K8060', 'wzmacniacz', 'Zestaw do montażu: dyskretny wzmacniacz mocy 200 W na tranzystorach Darlingtona.', 'https://cdn.velleman.eu/downloads/0/illustrated/illustrated_assembly_manual_k8060.pdf', TRUE, @sys);

-- Zawartość urządzeń (układy potwierdzone w schematach / BOM)
INSERT INTO device_components (device_id, component_id, quantity)
SELECT d.id, c.id, 1 FROM (
    SELECT 'PINE64' AS mf, 'PineTime' AS model, 'nRF52832' AS part UNION ALL
    SELECT 'PINE64' AS mf, 'PineTime' AS model, 'BMA421' AS part UNION ALL
    SELECT 'PINE64' AS mf, 'PineTime' AS model, 'HRS3300' AS part UNION ALL
    SELECT 'PINE64' AS mf, 'PineTime' AS model, 'SGM40561' AS part UNION ALL
    SELECT 'PINE64' AS mf, 'PineTime' AS model, 'CST816S' AS part UNION ALL
    SELECT 'PINE64' AS mf, 'PineTime' AS model, 'SGM2036' AS part UNION ALL
    SELECT 'SQFMI' AS mf, 'Watchy v2.0' AS model, 'ESP32-PICO-D4' AS part UNION ALL
    SELECT 'SQFMI' AS mf, 'Watchy v2.0' AS model, 'PCF8563' AS part UNION ALL
    SELECT 'SQFMI' AS mf, 'Watchy v2.0' AS model, 'BMA423' AS part UNION ALL
    SELECT 'SQFMI' AS mf, 'Watchy v2.0' AS model, 'CP2102' AS part UNION ALL
    SELECT 'SQFMI' AS mf, 'Watchy v2.0' AS model, 'ME6211C33M5G-N' AS part UNION ALL
    SELECT 'Fairphone' AS mf, 'Fairphone 4' AS model, 'SM7225' AS part UNION ALL
    SELECT 'Fairphone' AS mf, 'Fairphone 4' AS model, 'PM6350' AS part UNION ALL
    SELECT 'Fairphone' AS mf, 'Fairphone 4' AS model, 'PM7250B' AS part UNION ALL
    SELECT 'Fairphone' AS mf, 'Fairphone 4' AS model, 'WCN3988' AS part UNION ALL
    SELECT 'Fairphone' AS mf, 'Fairphone 4' AS model, 'LSM6DSOQTR' AS part UNION ALL
    SELECT 'Fairphone' AS mf, 'Fairphone 4' AS model, 'KM2V8001CM-B707' AS part UNION ALL
    SELECT 'Fairphone' AS mf, 'Fairphone 5' AS model, 'QCM6490' AS part UNION ALL
    SELECT 'Fairphone' AS mf, 'Fairphone 5' AS model, 'PM7325' AS part UNION ALL
    SELECT 'Fairphone' AS mf, 'Fairphone 5' AS model, 'PM7250B' AS part UNION ALL
    SELECT 'Fairphone' AS mf, 'Fairphone 5' AS model, 'WCN6750' AS part UNION ALL
    SELECT 'Fairphone' AS mf, 'Fairphone 5' AS model, 'LSM6DSOQTR' AS part UNION ALL
    SELECT 'Purism' AS mf, 'Librem 5' AS model, 'i.MX8MQ' AS part UNION ALL
    SELECT 'Purism' AS mf, 'Librem 5' AS model, 'BD71837MWV' AS part UNION ALL
    SELECT 'Purism' AS mf, 'Librem 5' AS model, 'BQ25895' AS part UNION ALL
    SELECT 'Purism' AS mf, 'Librem 5' AS model, 'MAX17055' AS part UNION ALL
    SELECT 'Purism' AS mf, 'Librem 5' AS model, 'TPS65982' AS part UNION ALL
    SELECT 'Purism' AS mf, 'Librem 5' AS model, 'WM8962' AS part UNION ALL
    SELECT 'CZ.NIC' AS mf, 'Turris Omnia' AS model, '88F6820' AS part UNION ALL
    SELECT 'CZ.NIC' AS mf, 'Turris Omnia' AS model, '88E6176' AS part UNION ALL
    SELECT 'CZ.NIC' AS mf, 'Turris Omnia' AS model, '88E1514' AS part UNION ALL
    SELECT 'CZ.NIC' AS mf, 'Turris Omnia' AS model, 'STM32F030R8T6' AS part UNION ALL
    SELECT 'CZ.NIC' AS mf, 'Turris Omnia' AS model, 'ATSHA204A' AS part UNION ALL
    SELECT 'CZ.NIC' AS mf, 'Turris Omnia' AS model, 'S25FL164K0XMFI011' AS part UNION ALL
    SELECT 'TP-Link' AS mf, 'Archer C7 v2' AS model, 'QCA9558' AS part UNION ALL
    SELECT 'TP-Link' AS mf, 'Archer C7 v2' AS model, 'QCA9880' AS part UNION ALL
    SELECT 'TP-Link' AS mf, 'Archer C7 v2' AS model, 'AR8327N' AS part UNION ALL
    SELECT 'TP-Link' AS mf, 'Archer C7 v2' AS model, 'W25Q128' AS part UNION ALL
    SELECT 'TP-Link' AS mf, 'TL-WR841N v9' AS model, 'QCA9533' AS part UNION ALL
    SELECT 'TP-Link' AS mf, 'TL-WR841N v9' AS model, 'MX25L3206E' AS part UNION ALL
    SELECT 'TP-Link' AS mf, 'TL-WR841N v9' AS model, 'A3S56D40GTP-50L' AS part UNION ALL
    SELECT 'GL.iNet' AS mf, 'GL-AR150' AS model, 'AR9331' AS part UNION ALL
    SELECT 'GL.iNet' AS mf, 'GL-AR150' AS model, 'W25Q128' AS part UNION ALL
    SELECT 'Linksys' AS mf, 'WRT54GL v1.1' AS model, 'BCM5352E' AS part UNION ALL
    SELECT 'Linksys' AS mf, 'WRT54GL v1.1' AS model, 'BCM2050' AS part UNION ALL
    SELECT 'Linksys' AS mf, 'WRT54GL v1.1' AS model, 'TE28F320C3BD90' AS part UNION ALL
    SELECT 'Linksys' AS mf, 'WRT54GL v1.1' AS model, 'HY5DU281622ET-J' AS part UNION ALL
    SELECT 'PINE64' AS mf, 'PineNote' AS model, 'RK3566' AS part UNION ALL
    SELECT 'PINE64' AS mf, 'PineNote' AS model, 'RK817' AS part UNION ALL
    SELECT 'PINE64' AS mf, 'PineNote' AS model, 'TPS65185' AS part UNION ALL
    SELECT 'PINE64' AS mf, 'PineNote' AS model, 'AW-CM256SM' AS part UNION ALL
    SELECT 'Hardkernel' AS mf, 'ODROID-GO' AS model, 'ESP32-WROVER' AS part UNION ALL
    SELECT 'Hardkernel' AS mf, 'ODROID-GO' AS model, 'CP2104' AS part UNION ALL
    SELECT 'Hardkernel' AS mf, 'ODROID-GO' AS model, 'PAM8304A' AS part UNION ALL
    SELECT 'Hardkernel' AS mf, 'ODROID-GO' AS model, 'XC6802A42XMR' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Classic Trackball rev1' AS model, 'ATmega32U4' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Classic Trackball rev1' AS model, 'PMW3360DM-T2QU' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Classic Trackball rev1' AS model, 'AP2202K-3.3' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Classic Trackball rev1' AS model, 'AP2204K-1.8' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Classic Trackball rev1' AS model, 'IP4220CZ6' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Mouse (RP2040)' AS model, 'RP2040' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Mouse (RP2040)' AS model, 'PMW3360DM-T2QU' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Mouse (RP2040)' AS model, 'AP2202K-3.3' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Mouse (RP2040)' AS model, 'AP2204K-1.8' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Thumb Trackball (RP2040)' AS model, 'RP2040' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Thumb Trackball (RP2040)' AS model, 'PMW3360DM-T2QU' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Thumb Trackball (RP2040)' AS model, 'AP2202K-3.3' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Thumb Trackball (RP2040)' AS model, 'AP2204K-1.8' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Adept Trackball' AS model, 'RP2040' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Adept Trackball' AS model, 'PMW3360DM-T2QU' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Adept Trackball' AS model, 'AP2202K-3.3' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Adept Trackball' AS model, 'AP2204K-1.8' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Nano Trackball' AS model, 'ATmega32U4' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Nano Trackball' AS model, 'ADNS-5050' AS part UNION ALL
    SELECT 'System76' AS mf, 'Launch (PCB rev 3.2)' AS model, 'RP2040' AS part UNION ALL
    SELECT 'System76' AS mf, 'Launch (PCB rev 3.2)' AS model, 'USB7206C' AS part UNION ALL
    SELECT 'System76' AS mf, 'Launch (PCB rev 3.2)' AS model, 'PTN5110' AS part UNION ALL
    SELECT 'System76' AS mf, 'Launch (PCB rev 3.2)' AS model, 'W25Q16JV' AS part UNION ALL
    SELECT 'System76' AS mf, 'Launch (PCB rev 3.2)' AS model, 'TLV62585' AS part UNION ALL
    SELECT 'System76' AS mf, 'Launch (PCB rev 3.2)' AS model, 'LP5907' AS part UNION ALL
    SELECT 'System76' AS mf, 'Launch Lite' AS model, 'AT90USB646' AS part UNION ALL
    SELECT 'System76' AS mf, 'Launch Lite' AS model, 'AP22811' AS part UNION ALL
    SELECT 'System76' AS mf, 'Launch Lite' AS model, 'USBLC6-2SC6' AS part UNION ALL
    SELECT 'ZSA' AS mf, 'ErgoDox EZ' AS model, 'ATmega32U4' AS part UNION ALL
    SELECT 'ZSA' AS mf, 'ErgoDox EZ' AS model, 'MCP23018' AS part UNION ALL
    SELECT 'ZSA' AS mf, 'ErgoDox EZ' AS model, 'AP2553W6' AS part UNION ALL
    SELECT 'ZSA' AS mf, 'ErgoDox EZ' AS model, 'CM1213A-02SO' AS part UNION ALL
    SELECT 'Ultimate Gadget Laboratories' AS mf, 'UHK60 v1' AS model, 'MK22FN512VLH12' AS part UNION ALL
    SELECT 'Ultimate Gadget Laboratories' AS mf, 'UHK60 v1' AS model, 'MKL03Z32VFK4' AS part UNION ALL
    SELECT 'Ultimate Gadget Laboratories' AS mf, 'UHK60 v1' AS model, 'IS31FL3731' AS part UNION ALL
    SELECT 'Ultimate Gadget Laboratories' AS mf, 'UHK60 v1' AS model, 'CAT24C256' AS part UNION ALL
    SELECT 'Ultimate Gadget Laboratories' AS mf, 'UHK60 v1' AS model, 'AZ1117E' AS part UNION ALL
    SELECT 'MNT Research' AS mf, 'Reform Keyboard 2.0' AS model, 'ATmega32U4' AS part UNION ALL
    SELECT 'MNT Research' AS mf, 'Reform Keyboard 2.0' AS model, 'TPS61185' AS part UNION ALL
    SELECT 'MNT Research' AS mf, 'Reform Keyboard 2.0' AS model, 'MCP1700-3302E' AS part UNION ALL
    SELECT 'MNT Research' AS mf, 'Reform Keyboard 2.0' AS model, 'USBLC6-2SC6' AS part UNION ALL
    SELECT 'MNT Research' AS mf, 'Reform Keyboard 4.0' AS model, 'RP2040' AS part UNION ALL
    SELECT 'MNT Research' AS mf, 'Reform Keyboard 4.0' AS model, 'W25Q32JV' AS part UNION ALL
    SELECT 'MNT Research' AS mf, 'Reform Keyboard 4.0' AS model, 'MCP1700-3302E' AS part UNION ALL
    SELECT 'MNT Research' AS mf, 'Reform Keyboard 4.0' AS model, 'USBLC6-2SC6' AS part UNION ALL
    SELECT 'MNT Research' AS mf, 'Reform Keyboard 4.0' AS model, 'SN74LV1T34' AS part UNION ALL
    SELECT 'Adafruit' AS mf, 'MacroPad RP2040' AS model, 'RP2040' AS part UNION ALL
    SELECT 'Adafruit' AS mf, 'MacroPad RP2040' AS model, 'SH1106' AS part UNION ALL
    SELECT 'Adafruit' AS mf, 'MacroPad RP2040' AS model, 'PAM8302' AS part UNION ALL
    SELECT 'Pimoroni' AS mf, 'Keybow 2040' AS model, 'RP2040' AS part UNION ALL
    SELECT 'Pimoroni' AS mf, 'Keybow 2040' AS model, 'IS31FL3731' AS part UNION ALL
    SELECT 'Pimoroni' AS mf, 'Keybow 2040' AS model, 'W25Q16JV' AS part UNION ALL
    SELECT 'Pimoroni' AS mf, 'Keybow 2040' AS model, 'NCP115ASN330T2G' AS part UNION ALL
    SELECT 'jfedor2' AS mf, 'Flatbox rev4.1' AS model, 'RP2040' AS part UNION ALL
    SELECT 'jfedor2' AS mf, 'Flatbox rev4.1' AS model, 'W25Q128' AS part UNION ALL
    SELECT 'jfedor2' AS mf, 'Flatbox rev4.1' AS model, 'TLV73333P' AS part UNION ALL
    SELECT 'jfedor2' AS mf, 'Flatbox rev4.1' AS model, 'ECMF02-4CMX8' AS part UNION ALL
    SELECT 'Ibanez' AS mf, 'Tube Screamer TS808' AS model, 'NJM4558' AS part UNION ALL
    SELECT 'Ibanez' AS mf, 'Tube Screamer TS808' AS model, '2SC1815' AS part UNION ALL
    SELECT 'Ibanez' AS mf, 'Tube Screamer TS808' AS model, '1N4148' AS part UNION ALL
    SELECT 'NwAvGuy' AS mf, 'Objective2 (O2)' AS model, 'NJM2068' AS part UNION ALL
    SELECT 'NwAvGuy' AS mf, 'Objective2 (O2)' AS model, 'NJM4556A' AS part UNION ALL
    SELECT 'NwAvGuy' AS mf, 'Objective2 (O2)' AS model, 'LM7812' AS part UNION ALL
    SELECT 'NwAvGuy' AS mf, 'Objective2 (O2)' AS model, 'LM7912' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Headphones (płytka Gould R1)' AS model, 'RP2040' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Headphones (płytka Gould R1)' AS model, 'PCM3060' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Headphones (płytka Gould R1)' AS model, 'OPA1688' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Headphones (płytka Gould R1)' AS model, 'LM2735' AS part UNION ALL
    SELECT 'Ploopy' AS mf, 'Headphones (płytka Gould R1)' AS model, 'W25Q16JV' AS part UNION ALL
    SELECT 'Korg' AS mf, 'monotron' AS model, 'LM324' AS part UNION ALL
    SELECT 'Korg' AS mf, 'monotron' AS model, 'SN74AHC14' AS part UNION ALL
    SELECT 'Korg' AS mf, 'monotron' AS model, 'TPA6111A2' AS part UNION ALL
    SELECT 'Korg' AS mf, 'monotron' AS model, 'TPS61071' AS part UNION ALL
    SELECT 'Korg' AS mf, 'monotron' AS model, '2SC4617' AS part UNION ALL
    SELECT 'Korg' AS mf, 'monotron DELAY' AS model, 'PT2399' AS part UNION ALL
    SELECT 'Korg' AS mf, 'monotron DELAY' AS model, 'LM324' AS part UNION ALL
    SELECT 'Korg' AS mf, 'monotron DELAY' AS model, 'SN74AHC14' AS part UNION ALL
    SELECT 'Korg' AS mf, 'monotron DELAY' AS model, 'TPA6111A2' AS part UNION ALL
    SELECT 'Korg' AS mf, 'monotron DELAY' AS model, 'TPS61071' AS part UNION ALL
    SELECT 'Korg' AS mf, 'monotron DUO' AS model, 'MSP430G2231' AS part UNION ALL
    SELECT 'Korg' AS mf, 'monotron DUO' AS model, 'LM324' AS part UNION ALL
    SELECT 'Korg' AS mf, 'monotron DUO' AS model, 'TPA6111A2' AS part UNION ALL
    SELECT 'Korg' AS mf, 'monotron DUO' AS model, 'TPS61071' AS part UNION ALL
    SELECT 'PINE64' AS mf, 'PineBuds Pro' AS model, 'BES2300YP' AS part UNION ALL
    SELECT 'PINE64' AS mf, 'PineBuds Pro' AS model, 'SY8821' AS part UNION ALL
    SELECT 'PINE64' AS mf, 'PineBuds Pro' AS model, 'CH342K' AS part UNION ALL
    SELECT 'Mutable Instruments' AS mf, 'Clouds' AS model, 'STM32F405RGT6' AS part UNION ALL
    SELECT 'Mutable Instruments' AS mf, 'Clouds' AS model, 'WM8731' AS part UNION ALL
    SELECT 'Mutable Instruments' AS mf, 'Clouds' AS model, 'MCP6004' AS part UNION ALL
    SELECT 'Mutable Instruments' AS mf, 'Clouds' AS model, 'TL072' AS part UNION ALL
    SELECT 'Mutable Instruments' AS mf, 'Clouds' AS model, 'LM1117DT-3.3' AS part UNION ALL
    SELECT 'Mutable Instruments' AS mf, 'Plaits' AS model, 'STM32F373CCT6' AS part UNION ALL
    SELECT 'Mutable Instruments' AS mf, 'Plaits' AS model, 'PCM5100A' AS part UNION ALL
    SELECT 'Mutable Instruments' AS mf, 'Plaits' AS model, 'TLC59281' AS part UNION ALL
    SELECT 'Mutable Instruments' AS mf, 'Plaits' AS model, 'MCP6004' AS part UNION ALL
    SELECT 'Mutable Instruments' AS mf, 'Plaits' AS model, 'TL072' AS part UNION ALL
    SELECT 'Mutable Instruments' AS mf, 'Plaits' AS model, 'LD2981ABU33' AS part UNION ALL
    SELECT 'Bastl Instruments' AS mf, 'Kastle' AS model, 'ATtiny85' AS part UNION ALL
    SELECT 'Tangent' AS mf, 'CMoy' AS model, 'OPA2132' AS part UNION ALL
    SELECT 'Velleman' AS mf, 'K4001' AS model, 'TDA2003' AS part UNION ALL
    SELECT 'Velleman' AS mf, 'K8060' AS model, 'TIP142' AS part UNION ALL
    SELECT 'Velleman' AS mf, 'K8060' AS model, 'TIP147' AS part UNION ALL
    SELECT 'Velleman' AS mf, 'K8060' AS model, 'BC639' AS part UNION ALL
    SELECT 'Velleman' AS mf, 'K8060' AS model, 'BC640' AS part UNION ALL
    SELECT 'Velleman' AS mf, 'K8060' AS model, 'BC547' AS part UNION ALL
    SELECT 'Velleman' AS mf, 'K8060' AS model, '1N5404' AS part
) m
JOIN devices d ON d.manufacturer = m.mf AND d.model = m.model
JOIN components c ON c.part_number = m.part;

-- Komponenty z ręcznych seedów zespołu (patrz DB.md, kolumna source).
UPDATE components SET source = 'manual' WHERE created_by = @sys AND source = 'user';

COMMIT;
