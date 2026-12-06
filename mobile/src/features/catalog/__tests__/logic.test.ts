import {
  addPicked,
  buildCategoryTree,
  componentInput,
  diffComponents,
  diffStrings,
  EMPTY_COMPONENT_FORM,
  EMPTY_DEVICE_FORM,
  eanError,
  formatPrice,
  groupForCategory,
  imageCredit,
  LISTING_TYPE_LABELS,
  matchesCategoryFilter,
  mergeCategoryTrees,
  nextOffset,
  parseQuantity,
  pluralPl,
  resultsLabel,
  routeId,
  sameUser,
  sortDocs,
  tradeNameError,
  uniqueCategories,
  validateComponent,
  validateDevice,
  validateInstruction,
} from '../logic';

describe('nextOffset', () => {
  it('zwraca offset następnej strony', () => {
    expect(nextOffset({ items: [1, 2], offset: 0, total: 5 })).toBe(2);
    expect(nextOffset({ items: [1, 2], offset: 2, total: 5 })).toBe(4);
  });

  it('koniec listy albo pusta strona to brak następnej', () => {
    expect(nextOffset({ items: [1], offset: 4, total: 5 })).toBeUndefined();
    expect(nextOffset({ items: [], offset: 0, total: 3 })).toBeUndefined();
  });
});

describe('pluralPl', () => {
  it('odmienia liczbę wyników', () => {
    expect(resultsLabel(0)).toBe('0 wyników');
    expect(resultsLabel(1)).toBe('1 wynik');
    expect(resultsLabel(3)).toBe('3 wyniki');
    expect(resultsLabel(12)).toBe('12 wyników');
    expect(resultsLabel(22)).toBe('22 wyniki');
    expect(pluralPl(115, 'a', 'b', 'c')).toBe('c');
  });
});

describe('formatPrice', () => {
  it('formatuje złote', () => {
    expect(formatPrice(12.5)).toBe('12,50 zł');
    expect(formatPrice(4)).toBe('4 zł');
    expect(formatPrice('7.25')).toBe('7,25 zł');
  });

  it('brak ceny to kreska', () => {
    expect(formatPrice(null)).toBe('—');
    expect(formatPrice(undefined)).toBe('—');
    expect(formatPrice('abc')).toBe('—');
  });
});

describe('sortDocs', () => {
  it('dokumentacja producenta przed AllDatasheet', () => {
    const docs = sortDocs([
      { source: 'alldatasheet', url: 'https://b' },
      { source: 'manufacturer', url: 'https://a' },
    ]);
    expect(docs.map((d) => d.source)).toEqual(['manufacturer', 'alldatasheet']);
  });
});

describe('imageCredit', () => {
  it('autor i licencja z bazy', () => {
    expect(imageCredit({ author: 'Ogidya', license: 'CC BY 4.0', uploaded_by: 'system' })).toEqual({
      author: 'Ogidya',
      license: 'CC BY 4.0',
    });
  });

  it('bez autora podpisuje osobę, która wysłała zdjęcie, ale nie konto systemowe', () => {
    expect(imageCredit({ author: null, license: null, uploaded_by: 'mrrooby' })).toEqual({
      author: 'mrrooby',
      license: null,
    });
    expect(imageCredit({ author: null, license: null, uploaded_by: 'system' })).toBeNull();
    expect(imageCredit({ author: ' ', license: null })).toBeNull();
  });
});

describe('uniqueCategories', () => {
  it('bez pustych i powtórzeń, alfabetycznie', () => {
    expect(
      uniqueCategories([
        { category: 'zasilanie' },
        { category: null },
        { category: 'audio' },
        { category: ' zasilanie ' },
        { category: 'czujnik' },
        { category: '' },
      ]),
    ).toEqual(['audio', 'czujnik', 'zasilanie']);
  });
});

describe('walidacja komponentu', () => {
  it('wymaga oznaczenia i nazwy', () => {
    expect(validateComponent(EMPTY_COMPONENT_FORM)).toEqual({
      part_number: 'Pole jest wymagane.',
      name: 'Pole jest wymagane.',
    });
  });

  it('sprawdza długości i linki http(s)', () => {
    const errors = validateComponent({
      ...EMPTY_COMPONENT_FORM,
      part_number: 'x'.repeat(101),
      name: 'NE555',
      category: 'k'.repeat(101),
      manufacturer_doc_url: 'ftp://plik',
      alldatasheet_url: 'https://www.alldatasheet.com/view.jsp?Searchword=NE555',
    });
    expect(Object.keys(errors).sort()).toEqual(['category', 'manufacturer_doc_url', 'part_number']);
  });

  it('pola opcjonalne puste wysyła jako null, przycina tekst', () => {
    expect(componentInput({ ...EMPTY_COMPONENT_FORM, part_number: ' NE555P ', name: 'Timer', manufacturer: '  ' })).toEqual({
      part_number: 'NE555P',
      name: 'Timer',
      manufacturer: null,
      category: null,
      description: null,
      manufacturer_doc_url: null,
      alldatasheet_url: null,
    });
  });
});

describe('walidacja urządzenia', () => {
  it('wymaga producenta i modelu', () => {
    expect(Object.keys(validateDevice(EMPTY_DEVICE_FORM)).sort()).toEqual(['manufacturer', 'model']);
    expect(validateDevice({ ...EMPTY_DEVICE_FORM, manufacturer: 'Lenovo', model: 'T480' })).toEqual({});
  });

  it('EAN ma 13 cyfr i nie powtarza się', () => {
    expect(eanError('0192330001181', [])).toBeNull();
    expect(eanError('123', [])).toBe('Kod EAN ma 13 cyfr.');
    expect(eanError('0192330001181', ['0192330001181'])).toBe('Ten kod już jest na liście.');
  });

  it('nazwa handlowa nie może być pusta ani powtórzona', () => {
    expect(tradeNameError('  ', [])).toBe('Wpisz nazwę handlową.');
    expect(tradeNameError('thinkpad t480', ['ThinkPad T480'])).toBe('Ta nazwa już jest na liście.');
    expect(tradeNameError('ThinkPad T480s', ['ThinkPad T480'])).toBeNull();
  });
});

describe('walidacja instrukcji', () => {
  it('wymaga tytułu i treści, komponenty bez powtórzeń', () => {
    expect(Object.keys(validateInstruction({ title: ' ', content: '' }, [])).sort()).toEqual(['content', 'title']);
    expect(
      validateInstruction({ title: 'Zegar', content: '## Kroki' }, [
        { component_id: 1, quantity: 1 },
        { component_id: 1, quantity: 2 },
      ]),
    ).toEqual({ components: 'Każdy komponent może wystąpić tylko raz.' });
  });
});

describe('parseQuantity', () => {
  it('liczba całkowita od 1', () => {
    expect(parseQuantity(' 3 ')).toBe(3);
    expect(parseQuantity('0')).toBeNull();
    expect(parseQuantity('1.5')).toBeNull();
    expect(parseQuantity('')).toBeNull();
  });
});

describe('addPicked', () => {
  it('dodaje nowy albo zwiększa ilość istniejącego', () => {
    const a = { component_id: 1, part_number: 'A', name: 'a', quantity: 1 };
    const list = addPicked([], a);
    expect(list).toEqual([a]);
    expect(addPicked(list, { ...a, quantity: 2 })).toEqual([{ ...a, quantity: 3 }]);
  });
});

describe('różnice przy zapisie urządzenia', () => {
  it('diffStrings', () => {
    expect(diffStrings(['a', 'b'], ['b', 'c'])).toEqual({ add: ['c'], remove: ['a'] });
  });

  it('zmiana ilości to usunięcie i ponowne dodanie', () => {
    expect(
      diffComponents(
        [
          { component_id: 1, quantity: 1 },
          { component_id: 2, quantity: 1 },
          { component_id: 3, quantity: 4 },
        ],
        [
          { component_id: 2, quantity: 2 },
          { component_id: 3, quantity: 4 },
          { component_id: 5, quantity: 1 },
        ],
      ),
    ).toEqual({
      remove: [1, 2],
      add: [
        { component_id: 2, quantity: 2 },
        { component_id: 5, quantity: 1 },
      ],
    });
  });
});

describe('routeId i sameUser', () => {
  it('routeId', () => {
    expect(routeId('12')).toBe(12);
    expect(routeId(['7'])).toBe(7);
    expect(routeId('0')).toBeNull();
    expect(routeId('abc')).toBeNull();
    expect(routeId(undefined)).toBeNull();
  });

  it('sameUser', () => {
    expect(sameUser('MrRooby', 'mrrooby')).toBe(true);
    expect(sameUser('a', null)).toBe(false);
  });
});

describe('dwupoziomowa taksonomia kategorii', () => {
  it('przypisuje kategorie urządzeń i komponentów bez względu na wielkość liter z fallbackiem Inne', () => {
    expect(groupForCategory('device', 'LAPTOP')).toBe('Komputery i peryferia');
    expect(groupForCategory('device', 'narzędzie')).toBe('Inne');
    expect(groupForCategory('device', null)).toBe('Inne');
    expect(groupForCategory('component', 'Mikrokontroler')).toBe('Układy cyfrowe i logika');
    expect(groupForCategory('component', 'wzmacniacz')).toBe('Audio i analog');
    expect(groupForCategory('device', 'wzmacniacz')).toBe('Audio i muzyka');
    expect(groupForCategory('component', 'nieznana')).toBe('Inne');
  });

  it('buduje drzewo niepustych grup w stałej kolejności i bez duplikatów', () => {
    const tree = buildCategoryTree('device', ['router', 'laptop', 'Laptop', 'narzędzie', '', null]);
    expect(tree).toEqual([
      { name: 'Komputery i peryferia', categories: ['laptop'] },
      { name: 'Mobilne i sieciowe', categories: ['router'] },
      { name: 'Inne', categories: ['narzędzie'] },
    ]);
  });

  it('łączy drzewa kategorii i sprawdza dopasowanie filtra', () => {
    const devTree = buildCategoryTree('device', ['laptop', 'narzędzie']);
    const compTree = buildCategoryTree('component', ['dioda', 'wyświetlacz']);
    const merged = mergeCategoryTrees(devTree, compTree);
    expect(merged.map((g) => g.name)).toEqual(['Komputery i peryferia', 'Półprzewodniki dyskretne', 'Inne']);
    expect(merged.find((g) => g.name === 'Inne')?.categories).toEqual(['narzędzie', 'wyświetlacz']);

    expect(matchesCategoryFilter('device', 'laptop', 'Komputery i peryferia', '')).toBe(true);
    expect(matchesCategoryFilter('device', 'laptop', 'Komputery i peryferia', 'router')).toBe(false);
    expect(matchesCategoryFilter('device', null, 'Inne', '')).toBe(true);
  });
});

describe('LISTING_TYPE_LABELS', () => {
  it('używa wielkich liter dla typów ogłoszeń', () => {
    expect(LISTING_TYPE_LABELS).toEqual({
      give: 'Oddam',
      seek: 'Szukam',
      sell: 'Sprzedam',
      trade: 'Wymienię',
    });
  });
});
