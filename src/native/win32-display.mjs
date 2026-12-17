/**
 * OneStage (壹舞台) — Win32 顯示器列舉（零腳本原生實作，T-06）
 * 以 Koffi 呼叫 user32.EnumDisplayDevicesW 取代舊版外部腳本探測：
 * 先列舉顯示轉接器（\\.\DISPLAYn），再列舉其下掛載的監視器（友善名稱與 DeviceID）。
 */

import koffi from 'koffi';

const user32 = koffi.load('user32.dll');

const DISPLAY_DEVICEW = koffi.struct('DISPLAY_DEVICEW', {
  cb: 'uint32',
  DeviceName: koffi.array('char16', 32, 'String'),
  DeviceString: koffi.array('char16', 128, 'String'),
  StateFlags: 'uint32',
  DeviceID: koffi.array('char16', 128, 'String'),
  DeviceKey: koffi.array('char16', 128, 'String')
});

const fnEnumDisplayDevicesW = user32.func(
  'bool __stdcall EnumDisplayDevicesW(str16 lpDevice, uint32 iDevNum, _Inout_ DISPLAY_DEVICEW *lpDisplayDevice, uint32 dwFlags)'
);

export const DISPLAY_DEVICE_ATTACHED_TO_DESKTOP = 0x1;
export const DISPLAY_DEVICE_PRIMARY_DEVICE = 0x4;
export const DISPLAY_DEVICE_MIRRORING_DRIVER = 0x8;
const EDD_GET_DEVICE_INTERFACE_NAME = 0x1;

function blankDevice() {
  return { cb: koffi.sizeof(DISPLAY_DEVICEW), DeviceName: '', DeviceString: '', StateFlags: 0, DeviceID: '', DeviceKey: '' };
}

function enumOne(deviceName, index, flags = 0) {
  const dev = blankDevice();
  const ok = fnEnumDisplayDevicesW(deviceName, index, dev, flags);
  return ok ? dev : null;
}

/**
 * 列出所有顯示轉接器及其監視器。
 * @returns {Array<{adapterName:string, adapterString:string, attached:boolean, primary:boolean,
 *   monitors:Array<{friendlyName:string, deviceId:string, devicePath:string}>}>}
 */
export function enumDisplayAdapters() {
  const adapters = [];
  for (let i = 0; i < 32; i++) {
    const a = enumOne(null, i);
    if (!a) break;
    if (a.StateFlags & DISPLAY_DEVICE_MIRRORING_DRIVER) continue;
    const monitors = [];
    for (let m = 0; m < 8; m++) {
      const mon = enumOne(a.DeviceName, m);
      if (!mon) break;
      const iface = enumOne(a.DeviceName, m, EDD_GET_DEVICE_INTERFACE_NAME);
      monitors.push({
        friendlyName: mon.DeviceString,
        deviceId: mon.DeviceID,
        devicePath: iface?.DeviceID || mon.DeviceID
      });
    }
    adapters.push({
      adapterName: a.DeviceName,
      adapterString: a.DeviceString,
      attached: Boolean(a.StateFlags & DISPLAY_DEVICE_ATTACHED_TO_DESKTOP),
      primary: Boolean(a.StateFlags & DISPLAY_DEVICE_PRIMARY_DEVICE),
      monitors
    });
  }
  return adapters;
}
