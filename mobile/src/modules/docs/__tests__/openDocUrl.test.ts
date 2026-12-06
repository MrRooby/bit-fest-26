import { Linking } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import { isSafeDocUrl, openDocUrl } from '../openDocUrl';

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));

const openBrowser = WebBrowser.openBrowserAsync as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

describe('isSafeDocUrl', () => {
  it.each([
    ['https://ww1.microchip.com/downloads/en/DeviceDoc/ATmega328P.pdf', true],
    ['http://www.alldatasheet.com/view.jsp?Searchword=NE555', true],
    ['  https://www.smdcode.net/en/smd-code/J3Y ', true],
    ['javascript:alert(1)', false],
    ['file:///sdcard/x.pdf', false],
    ['intent://scan/#Intent;scheme=zxing;end', false],
    ['https://', false],
    ['', false],
    [null, false],
  ])('%s → %s', (url, expected) => {
    expect(isSafeDocUrl(url)).toBe(expected);
  });
});

describe('openDocUrl', () => {
  it('otwiera w Custom Tabs', async () => {
    openBrowser.mockResolvedValue({ type: 'dismiss' });
    expect(await openDocUrl(' https://example.com/a.pdf ')).toBe('opened');
    expect(openBrowser).toHaveBeenCalledWith('https://example.com/a.pdf', expect.any(Object));
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it('bez przeglądarki z Custom Tabs → system', async () => {
    openBrowser.mockRejectedValue(new Error('No matching browser activity found'));
    expect(await openDocUrl('https://example.com')).toBe('opened');
    expect(Linking.openURL).toHaveBeenCalledWith('https://example.com');
  });

  it('niebezpieczny URL nie jest otwierany', async () => {
    expect(await openDocUrl('javascript:alert(1)')).toBe('invalid_url');
    expect(openBrowser).not.toHaveBeenCalled();
  });

  it('obie drogi zawodzą → failed', async () => {
    openBrowser.mockRejectedValue(new Error('x'));
    (Linking.openURL as jest.Mock).mockRejectedValue(new Error('y'));
    expect(await openDocUrl('https://example.com')).toBe('failed');
  });
});
