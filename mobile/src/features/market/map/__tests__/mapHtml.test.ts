import { buildMapHtml, parseMapMessage, scriptJson, validPoints, type MapPoint } from '../mapHtml';

const colors = { bg: '#13151c', panel: '#20232e', text: '#e2d2b9', accent: '#ff963f', line: '#554b4b' };

describe('scriptJson', () => {
  it('nie pozwala zamknąć skryptu z danych', () => {
    const out = scriptJson({ title: '</script><img src=x onerror=alert(1)>' });
    expect(out).not.toContain('</script>');
    expect(out).not.toContain('<');
    expect(JSON.parse(out)).toEqual({ title: '</script><img src=x onerror=alert(1)>' });
  });
});

describe('buildMapHtml', () => {
  it('wstawia tytuły tylko jako dane, nie HTML', () => {
    const points: MapPoint[] = [{ id: 1, lat: 50.26, lng: 19.02, title: '<b>Router</b>', subtitle: 'oddam · 0 zł' }];
    const html = buildMapHtml(points, colors, { open: 'Zobacz ogłoszenie', noInternet: 'Mapa wymaga internetu.' });
    expect(html).not.toContain('<b>Router</b>');
    expect(html).toContain('\\u003cb\\u003eRouter');
    expect(html).toContain('textContent');
  });

  it('odrzuca kolory spoza palety', () => {
    const html = buildMapHtml([], { ...colors, accent: 'red;}</style><script>' }, { open: 'x', noInternet: 'y' });
    expect(html).not.toContain('</style><script>');
    expect(html).toContain('#ff963f');
  });
});

describe('validPoints', () => {
  it('pomija złe współrzędne', () => {
    const base = { title: 't', subtitle: 's' };
    expect(
      validPoints([
        { id: 1, lat: 50, lng: 19, ...base },
        { id: 2, lat: Number.NaN, lng: 19, ...base },
        { id: 3, lat: 95, lng: 19, ...base },
        { id: 4, lat: 50, lng: 190, ...base },
      ]).map((p) => p.id),
    ).toEqual([1]);
  });
});

describe('parseMapMessage', () => {
  it('przyjmuje tylko znane wiadomości', () => {
    expect(parseMapMessage('{"type":"open","id":7}')).toEqual({ type: 'open', id: 7 });
    expect(parseMapMessage('{"type":"ready"}')).toEqual({ type: 'ready' });
    expect(parseMapMessage('{"type":"open","id":"7"}')).toBeNull();
    expect(parseMapMessage('{"type":"open","id":-1}')).toBeNull();
    expect(parseMapMessage('{"type":"navigate","url":"http://x"}')).toBeNull();
    expect(parseMapMessage('zepsute')).toBeNull();
    expect(parseMapMessage(42)).toBeNull();
  });
});
