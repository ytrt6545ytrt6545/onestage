/**
 * OneStage (壹舞台) — 現場只讀探針：偵測螢幕拓撲與 Zoom / CptHost 可見視窗
 * 用法：
 *   node scripts/probe-zoom-windows.mjs
 *   node scripts/probe-zoom-windows.mjs --json
 */

import { enablePerMonitorDpiV2 } from '../src/native/win32.mjs';
import { probeZoomWindows } from '../src/native/win32-zoom.mjs';

const asJson = process.argv.includes('--json');

enablePerMonitorDpiV2();
const result = probeZoomWindows();

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

console.log('=== OneStage Zoom 視窗與螢幕拓撲唯讀探針 ===');
console.log(`時間戳：${new Date(result.timestamp).toLocaleString('zh-TW', { hour12: false })}`);
console.log(`螢幕數量：${result.monitors.length}（虛擬螢幕：${result.virtualMonitors.length}）`);
console.log('');

console.log('--- 螢幕清單 ---');
console.table(
  result.monitors.map((m) => ({
    tag: [m.isPrimary ? 'PRIMARY' : '', m.isVirtual ? 'VIRTUAL' : ''].filter(Boolean).join(',') || 'SECONDARY',
    device: m.deviceName,
    rect: `${m.rect.left},${m.rect.top} (${m.rect.width}x${m.rect.height})`,
    adapter: m.adapterString,
    friendly: m.monitorFriendlyName
  }))
);

console.log('');
console.log(`--- Zoom / CptHost 可見視窗（共 ${result.windows.length} 個，zoomRunning=${result.zoomRunning}）---`);
if (result.windows.length === 0) {
  console.log('目前未偵測到可見的 Zoom.exe / CptHost.exe 視窗。');
  console.log('提示：請開啟 Zoom 並開始分享虛擬螢幕後，再執行一次本探針即可抓出黑塊與浮窗現行犯。');
} else {
  console.table(
    result.windows.map((w) => ({
      hwnd: w.hwndHex,
      pid: w.pid,
      exe: w.exeName,
      class: w.className,
      title: w.title.slice(0, 32),
      rect: `${w.rect.left},${w.rect.top} (${w.rect.width}x${w.rect.height})`,
      affinity: `0x${w.displayAffinity.toString(16)}`,
      inVirtual: w.inVirtualMonitor ? `YES (${w.matchedVirtualMonitor})` : 'no',
      roleHint: w.roleHint
    }))
  );
}

if (result.onVirtualMonitor.length > 0) {
  console.log('');
  console.log(`!!! 高亮警報：偵測到 ${result.onVirtualMonitor.length} 個 Zoom 視窗落入虛擬螢幕 !!!`);
  for (const w of result.onVirtualMonitor) {
    const flag = w.hasExcludeFromCapture ? ' [防擷取遮罩/黑塊嫌疑]' : '';
    console.log(
      `  - ${w.hwndHex} | ${w.exeName} (PID ${w.pid}) | class=${w.className} | title="${w.title}" | ` +
      `rect=${w.rect.left},${w.rect.top} ${w.rect.width}x${w.rect.height} | ` +
      `affinity=0x${w.displayAffinity.toString(16)} | role=${w.roleHint}${flag}`
    );
  }
}
