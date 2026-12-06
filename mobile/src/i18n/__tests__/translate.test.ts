import { isLanguage, translate } from '../translate';

describe('translate', () => {
  it('zostawia polski bez zmian', () => {
    expect(translate('Mój profil', 'pl')).toBe('Mój profil');
  });

  it('tłumaczy całe frazy ze słownika', () => {
    expect(translate('Ustawienia', 'szl')).toBe('Sztelōnki');
    expect(translate('Mój profil', 'szl')).toBe('Mōj profil');
    expect(translate('Dodaj ogłoszenie', 'szl')).toBe('Przidej ôgłoszynie');
  });

  it('nie tłumaczy drugi raz już przetłumaczonego tekstu', () => {
    // W projekcie „Mōj profil” zmieniało się jeszcze na „Mōj Profil”.
    expect(translate('Mój profil', 'szl')).not.toContain('Profil');
  });

  it('podmienia tylko całe słowa', () => {
    expect(translate('Cenach', 'szl')).toBe('Cenach');
    expect(translate('Cena: 5 zł', 'szl')).toBe('Cyna: 5 zł');
  });

  it('przy niepasującej dłuższej frazie próbuje krótszej', () => {
    // „Dodaj komponent” pasuje do „Dodaj komponentów” tylko jako prefiks słowa, więc nie;
    // wtedy „Dodaj” i „komponentów” tłumaczą się osobno.
    expect(translate('Dodaj komponentów', 'szl')).toBe('Przidej kōmpōnyntōw');
  });

  it('tłumaczy pojedyncze słowa w dowolnym zdaniu i dopasowuje wielką literę', () => {
    expect(translate('Usuń ogłoszenie', 'szl')).toBe('Wyciep ôgłoszynie');
    expect(translate('Nie znaleziono.', 'szl')).toBe('Niy znŏleziono.');
    expect(translate('Brak połączenia z serwerem.', 'szl')).toBe('Niy ma połōnczynia z serwerem.');
    expect(translate('Coś poszło nie tak.', 'szl')).toBe('Cosik poszło niy tak.');
    expect(translate('Tak, usuń', 'szl')).toBe('Ja, wyciep');
  });

  it('wpis z wielkiej litery w środku zdania pisze małą', () => {
    // „Dodaj” jest w słowniku wielką literą.
    expect(translate('Kliknij dodaj', 'szl')).toBe('Kliknij przidej');
  });

  it('zachowuje wielkie litery', () => {
    expect(translate('USTAWIENIA', 'szl')).toBe('SZTELŌNKI');
  });

  it('tłumaczy frazy wewnątrz zdania', () => {
    expect(translate('Witaj w warsztacie!', 'szl')).toBe('Witej we werk sztacie!');
  });

  it('tłumaczy na angielski i zachowuje warianty wielkości liter', () => {
    expect(translate('Ustawienia', 'en')).toBe('Settings');
    expect(translate('Witaj w warsztacie!', 'en')).toBe('Welcome to the workshop!');
    expect(translate('Kwa! Porozmawiajmy o elektronice', 'en')).toBe("Quack! Let's talk electronics");
    expect(translate('Wszystkie', 'en')).toBe('All');
    expect(translate('wszystkie', 'en')).toBe('all');
    expect(translate('Tuptanie', 'en')).toBe('Waddling');
  });

  it('tłumaczy nowe i ujednolicone etykiety na en i szl', () => {
    expect(translate('Inventory', 'en')).toBe('Inventory');
    expect(translate('Inventory', 'szl')).toBe('Asortymynt');
    expect(translate('Crafting', 'en')).toBe('Crafting');
    expect(translate('Crafting', 'szl')).toBe('Kraftowanie');
    expect(translate('Skanuj', 'en')).toBe('Scan');
    expect(translate('Wszystko', 'en')).toBe('All');
    expect(translate('Wszystko', 'szl')).toBe('Wszyjsko');
    expect(translate('Wystaw', 'en')).toBe('Post');
    expect(translate('Wystaw', 'szl')).toBe('Wystŏw');
    expect(translate('Zgłoś usterkę', 'en')).toBe('Report fault');
    expect(translate('Zgłoś usterkę', 'szl')).toBe('Zgłoś felerka');
    expect(translate('Poziom, punkty i szczegóły', 'en')).toBe('Level, points & details');
    expect(translate('Poziom, punkty i szczegóły', 'szl')).toBe('Poziōm, punkty i szczygōły');
    expect(translate('Pokaż historię punktów', 'en')).toBe('Show point history');
    expect(translate('Ukryj historię punktów', 'en')).toBe('Hide point history');
    expect(translate('Cały ranking', 'en')).toBe('Full leaderboard');
    expect(translate('Cały ranking', 'szl')).toBe('Cołki ranking');
    expect(translate('Przetwarzam zdjęcie…', 'en')).toBe('Processing photo…');
    expect(translate('Przetwarzam zdjęcie…', 'szl')).toBe('Przerōbiōm fotka…');
    expect(translate('Wszystkie w grupie', 'en')).toBe('All in group');
    expect(translate('Najwięcej odpowiedzi', 'en')).toBe('Most replies');
    expect(translate('Bez odpowiedzi', 'en')).toBe('Unanswered');
  });

  it('rozpoznaje języki', () => {
    expect(isLanguage('szl')).toBe(true);
    expect(isLanguage('en')).toBe(true);
    expect(isLanguage('de')).toBe(false);
  });
});
