import * as ImagePicker from 'expo-image-picker';

import { ensureCameraPermission, toCameraPermission } from '../permissions';

jest.mock('expo-image-picker', () => ({
  getCameraPermissionsAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
}));

const getMock = ImagePicker.getCameraPermissionsAsync as jest.Mock;
const requestMock = ImagePicker.requestCameraPermissionsAsync as jest.Mock;

beforeEach(() => {
  getMock.mockReset();
  requestMock.mockReset();
});

describe('toCameraPermission', () => {
  it.each([
    [{ granted: true, canAskAgain: true }, 'granted'],
    [{ granted: true, canAskAgain: false }, 'granted'],
    [{ granted: false, canAskAgain: true }, 'denied'],
    [{ granted: false, canAskAgain: false }, 'blocked'],
  ])('%o → %s', (input, expected) => {
    expect(toCameraPermission(input)).toBe(expected);
  });
});

describe('ensureCameraPermission', () => {
  it('nie pyta ponownie, gdy już przyznane', async () => {
    getMock.mockResolvedValue({ granted: true, canAskAgain: true });
    expect(await ensureCameraPermission()).toBe('granted');
    expect(requestMock).not.toHaveBeenCalled();
  });

  it('nie pyta, gdy zablokowane („nie pytaj ponownie”)', async () => {
    getMock.mockResolvedValue({ granted: false, canAskAgain: false });
    expect(await ensureCameraPermission()).toBe('blocked');
    expect(requestMock).not.toHaveBeenCalled();
  });

  it('pyta, gdy można', async () => {
    getMock.mockResolvedValue({ granted: false, canAskAgain: true });
    requestMock.mockResolvedValue({ granted: false, canAskAgain: false });
    expect(await ensureCameraPermission()).toBe('blocked');
    expect(requestMock).toHaveBeenCalledTimes(1);
  });
});
