import { ApiError, NetworkError } from '@/api/client';

import {
  addTags,
  chatErrorText,
  chatRole,
  chatRouteParams,
  cleanText,
  composeBlockReason,
  filterTags,
  formatWhen,
  initial,
  isMine,
  latestWindowOffset,
  normalizeTag,
  parseApiDate,
  previewText,
  repliesLabel,
  splitTagDraft,
  tagSuggestions,
  TAGS_MAX,
  THREAD_SORTS,
  wasEdited,
} from '../logic';

/** Czas lokalny zapisany tak, jak zwraca go backend (UTC bez strefy). */
function apiDate(local: Date): string {
  return local.toISOString().slice(0, 19);
}

const seller = (username: string) => ({ seller: { username } });

describe('parseApiDate', () => {
  it('traktuje datę bez strefy jako UTC', () => {
    expect(parseApiDate('2026-12-05T20:03:49').toISOString()).toBe('2026-12-05T20:03:49.000Z');
  });
  it('zostawia podaną strefę', () => {
    expect(parseApiDate('2026-12-05T20:03:49+01:00').toISOString()).toBe('2026-12-05T19:03:49.000Z');
    expect(parseApiDate('2026-12-05T20:03:49Z').toISOString()).toBe('2026-12-05T20:03:49.000Z');
  });
});

describe('formatWhen', () => {
  const now = new Date(2026, 11, 5, 22, 0);
  it('dziś tylko godzina', () => {
    expect(formatWhen(apiDate(new Date(2026, 11, 5, 9, 7)), now)).toBe('09:07');
  });
  it('w tym roku dzień i miesiąc', () => {
    expect(formatWhen(apiDate(new Date(2026, 2, 3, 14, 5)), now)).toBe('3.03 14:05');
  });
  it('wcześniej z rokiem', () => {
    expect(formatWhen(apiDate(new Date(2025, 11, 31, 23, 59)), now)).toBe('31.12.2025 23:59');
  });
  it('pusty tekst dla błędnej daty', () => {
    expect(formatWhen('nie-data', now)).toBe('');
  });
});

describe('drobne', () => {
  it('initial', () => {
    expect(initial('mrrooby')).toBe('M');
    expect(initial('  żuk')).toBe('Ż');
    expect(initial('')).toBe('?');
  });
  it('repliesLabel', () => {
    expect(repliesLabel(0)).toBe('0 odpowiedzi');
    expect(repliesLabel(1)).toBe('1 odpowiedź');
    expect(repliesLabel(5)).toBe('5 odpowiedzi');
  });
  it('latestWindowOffset', () => {
    expect(latestWindowOffset(10, 200)).toBe(0);
    expect(latestWindowOffset(250, 200)).toBe(50);
  });
  it('isMine', () => {
    expect(isMine({ sender: 'a' }, 'a')).toBe(true);
    expect(isMine({ sender: 'a' }, 'b')).toBe(false);
    expect(isMine({ sender: 'a' }, null)).toBe(false);
  });
  it('previewText w jednym wierszu', () => {
    expect(previewText({ body: ' Cześć,\n\nmasz   to? ' })).toBe('Cześć, masz to?');
  });
  it('cleanText', () => {
    expect(cleanText('  hej ', 10)).toBe('hej');
    expect(cleanText('   ', 10)).toBeNull();
    expect(cleanText('x'.repeat(11), 10)).toBeNull();
  });
  it('wasEdited', () => {
    expect(wasEdited({ created_at: '2026-12-05T20:00:00', updated_at: '2026-12-05T20:00:00' })).toBe(false);
    expect(wasEdited({ created_at: '2026-12-05T20:00:00', updated_at: '2026-12-05T20:05:00' })).toBe(true);
  });
});

describe('chatRouteParams', () => {
  const conversation = { listing_id: 4, with_username: 'awrness' };
  it('wystawiający podaje with', () => {
    expect(chatRouteParams(conversation, seller('mrrooby'), 'mrrooby')).toEqual({ listingId: '4', with: 'awrness' });
  });
  it('zainteresowany bez with', () => {
    expect(chatRouteParams({ listing_id: 2, with_username: 'awrness' }, seller('awrness'), 'mrrooby')).toEqual({
      listingId: '2',
    });
  });
  it('bez danych ogłoszenia podaje with', () => {
    expect(chatRouteParams(conversation, undefined, 'mrrooby')).toEqual({ listingId: '4', with: 'awrness' });
  });
});

describe('chatRole', () => {
  it('zainteresowany rozmawia z wystawiającym i ignoruje with', () => {
    expect(chatRole(seller('awrness'), 'mrrooby', 'ktos')).toEqual({ amSeller: false, peer: 'awrness', withUser: null });
  });
  it('wystawiający z with', () => {
    expect(chatRole(seller('mrrooby'), 'mrrooby', 'salaan')).toEqual({
      amSeller: true,
      peer: 'salaan',
      withUser: 'salaan',
    });
  });
  it('wystawiający bez with albo z własnym nickiem', () => {
    expect(chatRole(seller('mrrooby'), 'mrrooby', null).peer).toBeNull();
    expect(chatRole(seller('mrrooby'), 'mrrooby', 'mrrooby').withUser).toBeNull();
  });
});

describe('composeBlockReason', () => {
  const buyer = { amSeller: false, peer: 'awrness', withUser: null };
  const owner = { amSeller: true, peer: 'salaan', withUser: 'salaan' };
  it('istniejąca rozmowa zawsze otwarta', () => {
    expect(composeBlockReason(buyer, false, 3)).toBeNull();
    expect(composeBlockReason(owner, false, 1)).toBeNull();
  });
  it('nowa rozmowa przy aktywnym ogłoszeniu', () => {
    expect(composeBlockReason(buyer, true, 0)).toBeNull();
  });
  it('nowa rozmowa przy zamkniętym ogłoszeniu', () => {
    expect(composeBlockReason(buyer, false, 0)).toMatch(/zamknięte/);
  });
  it('wystawiający nie pisze pierwszy', () => {
    expect(composeBlockReason(owner, true, 0)).toMatch(/napisze/);
    expect(composeBlockReason({ amSeller: true, peer: null, withUser: null }, true, 0)).toMatch(/Wybierz/);
  });
});

describe('chatErrorText', () => {
  it('403 i 409 czytelnie, bez tekstu serwera', () => {
    expect(chatErrorText(new ApiError(403, 'x'), true)).toEqual({
      text: 'Odpowiadasz tylko osobom, które napisały w sprawie ogłoszenia.',
      raw: false,
    });
    expect(chatErrorText(new ApiError(403, 'x'), false).text).toMatch(/wystawiającym/);
    expect(chatErrorText(new ApiError(409, 'x'), false).text).toMatch(/zamknięte/);
  });
  it('inne błędy z serwera albo sieci', () => {
    expect(chatErrorText(new ApiError(422, 'Za długa wiadomość'), false)).toEqual({
      text: 'Za długa wiadomość',
      raw: true,
    });
    expect(chatErrorText(new NetworkError('Brak połączenia z serwerem.'), false).text).toBe(
      'Brak połączenia z serwerem.',
    );
  });
});

describe('tagi i sortowanie forum', () => {
  it('normalizeTag ujednolica wielkość liter, polskie znaki, spacje i usuwa znaki specjalne', () => {
    expect(normalizeTag('  #Hot Air  ')).toBe('hot-air');
    expect(normalizeTag('Zasilacz_ATX--v2!')).toBe('zasilacz_atx-v2');
    expect(normalizeTag('Źródło')).toBe('źródło');
    expect(normalizeTag('---')).toBe('');
  });

  it('addTags usuwa duplikaty i respektuje limit TAGS_MAX', () => {
    expect(addTags(['diy'], 'DIY, hot air, #odzysk,  ,')).toEqual(['diy', 'hot-air', 'odzysk']);
    const full = addTags([], 'a,b,c,d,e,f,g');
    expect(full).toHaveLength(TAGS_MAX);
    expect(full).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('splitTagDraft przenosi tagi przed przecinkiem i zostawia resztę w polu', () => {
    expect(splitTagDraft([], 'lutowanie')).toEqual({ tags: [], draft: 'lutowanie' });
    expect(splitTagDraft(['diy'], ' #Hot Air , zas')).toEqual({
      tags: ['diy', 'hot-air'],
      draft: 'zas',
    });
  });

  it('tagSuggestions pomija wybrane i filtruje po fragmencie', () => {
    const popular = ['zasilacz', 'lutowanie', 'hot-air', 'odzysk', 'diy'];
    expect(tagSuggestions(popular, ['diy'], 'lu', 4)).toEqual(['lutowanie']);
    expect(tagSuggestions(popular, ['diy'], '', 2)).toEqual(['zasilacz', 'lutowanie']);
  });

  it('filterTags trzyma wybrany tag na początku, jeśli nie ma go w popularnych', () => {
    expect(filterTags(['diy', 'odzysk'], null)).toEqual(['diy', 'odzysk']);
    expect(filterTags(['diy', 'odzysk'], 'odzysk')).toEqual(['diy', 'odzysk']);
    expect(filterTags(['diy', 'odzysk'], 'rzadki')).toEqual(['rzadki', 'diy', 'odzysk']);
  });

  it('THREAD_SORTS zawiera wszystkie cztery tryby sortowania', () => {
    expect(THREAD_SORTS.map((s) => s.value)).toEqual(['active', 'newest', 'popular', 'unanswered']);
  });
});
