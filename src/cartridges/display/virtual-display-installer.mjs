/**
 * OneStage (壹舞台) — 開源虛擬螢幕驅動（MttVDD）純 Node.js 下載與提權安裝卡匣
 * - 零腳本、零殼層：以 fetch 下載、zip-reader.mjs extractZip 解壓、win32-uac.mjs 原生 UAC 提權
 * - 提權子進程直接以 OneStage 自身帶 `--onestage-install-vdd <task.json>` 執行 nefconw.exe
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { extractZip } from '../updater/zip-reader.mjs';
import { runElevatedProcess } from '../../native/win32-uac.mjs';

export const VDD_ZIP_URL = 'https://github.com/VirtualDrivers/Virtual-Display-Driver/releases/download/25.5.2/Signed-Driver-v24.12.24-x64.zip';
export const NEFCON_ZIP_URL = 'https://github.com/nefarius/nefcon/releases/download/v1.21.1/nefcon_v1.21.1.zip';
export const VDD_HARDWARE_ID = 'Root\\MttVDD';
export const DISPLAY_CLASS_GUID = '4d36e968-e325-11ce-bfc1-08002be10318';

function hasUsableZipFile(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size < 1024) return false;
    const fd = fs.openSync(filePath, 'r');
    try {
      const sig = Buffer.alloc(4);
      fs.readSync(fd, sig, 0, 4, 0);
      return sig[0] === 0x50 && sig[1] === 0x4b;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

async function downloadFile(url, destPath, fetchFn) {
  if (hasUsableZipFile(destPath)) return destPath;
  if (typeof fetchFn !== 'function') throw new Error('目前環境不支援 HTTP 下載');
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const tmpPath = `${destPath}.tmp`;
  fs.rmSync(tmpPath, { force: true });

  const res = await fetchFn(url, { headers: { 'User-Agent': 'onestage-virtual-display-installer' } });
  if (!res.ok) throw new Error(`下載失敗（HTTP ${res.status}）：${path.basename(destPath)}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1024 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    throw new Error(`下載檔案非有效 ZIP：${path.basename(destPath)}`);
  }
  fs.writeFileSync(tmpPath, buf);
  fs.renameSync(tmpPath, destPath);
  return destPath;
}

function findFileRecursive(rootDir, predicate) {
  const matches = [];
  function walk(dir) {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (predicate(full, ent.name)) matches.push(full);
    }
  }
  walk(rootDir);
  return matches;
}

function pickNefconExe(nefDir) {
  const all = findFileRecursive(nefDir, (_full, name) => name.toLowerCase() === 'nefconw.exe');
  if (!all.length) return '';
  return all.find((p) => /[\\/]x64[\\/]/i.test(p)) || all[0];
}

function safeWriteJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function readJsonOrNull(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * 提權子進程入口：讀取 taskJsonPath 並以 nefconw.exe 建立與安裝 MttVDD 驅動。
 * @param {string} taskJsonPath
 * @param {{ execFileSyncFn?: Function, vddConfigDir?: string }} [opts]
 * @returns {{ ok: boolean, error: string, steps: Array<object> }}
 */
export function runElevatedVddInstallTask(taskJsonPath, {
  execFileSyncFn = execFileSync,
  vddConfigDir = 'C:\\VirtualDisplayDriver'
} = {}) {
  const steps = [];
  let resultPath = '';
  try {
    const task = JSON.parse(fs.readFileSync(taskJsonPath, 'utf8'));
    resultPath = task.resultPath || '';
    const { infPath, xmlSrc, nefconExe } = task;
    if (!infPath || !nefconExe) {
      throw new Error('安裝任務檔缺少 infPath 或 nefconExe');
    }

    fs.mkdirSync(vddConfigDir, { recursive: true });
    const xmlDst = path.join(vddConfigDir, 'vdd_settings.xml');
    if (xmlSrc && fs.existsSync(xmlSrc) && !fs.existsSync(xmlDst)) {
      fs.copyFileSync(xmlSrc, xmlDst);
      steps.push({ step: 'copy_xml', ok: true, target: xmlDst });
    } else {
      steps.push({ step: 'copy_xml', ok: true, skipped: true });
    }

    const runOpts = { windowsHide: true, encoding: 'utf8' };
    try {
      execFileSyncFn(
        nefconExe,
        ['--remove-device-node', '--hardware-id', VDD_HARDWARE_ID, '--class-guid', DISPLAY_CLASS_GUID],
        { ...runOpts, timeout: 20000 }
      );
      steps.push({ step: 'remove_node', ok: true });
    } catch (err) {
      steps.push({ step: 'remove_node', ok: false, ignored: true, message: String(err?.message || err) });
    }

    execFileSyncFn(
      nefconExe,
      ['--create-device-node', '--class-name', 'Display', '--class-guid', DISPLAY_CLASS_GUID, '--hardware-id', VDD_HARDWARE_ID],
      { ...runOpts, timeout: 30000 }
    );
    steps.push({ step: 'create_node', ok: true });

    execFileSyncFn(
      nefconExe,
      ['--install-driver', '--inf-path', infPath],
      { ...runOpts, timeout: 60000 }
    );
    steps.push({ step: 'install_driver', ok: true });

    const out = { ok: true, error: '', steps };
    if (resultPath) safeWriteJson(resultPath, out);
    return out;
  } catch (err) {
    const out = { ok: false, error: String(err?.message || err), steps };
    if (resultPath) {
      try { safeWriteJson(resultPath, out); } catch {}
    }
    return out;
  }
}

/**
 * 下載簽章版 Virtual-Display-Driver (MttVDD) + nefcon，解壓並透過 UAC 提權完成安裝。
 */
export async function installVirtualDisplayDriver({
  dataDir,
  execPath = process.execPath,
  isPackaged = false,
  projectRoot = '',
  env = process.env,
  fetchFn = globalThis.fetch,
  runElevated = runElevatedProcess
} = {}) {
  if (process.platform !== 'win32') {
    return { ok: false, code: 'DISPLAY_UNSUPPORTED_PLATFORM', error: '自動安裝虛擬螢幕僅支援 Windows 系統' };
  }
  if (!dataDir) {
    return { ok: false, code: 'DISPLAY_INSTALL_FAILED', error: '缺少資料目錄，無法下載虛擬螢幕驅動' };
  }

  const vendorDir = path.join(dataDir, 'virtual-display');
  const vddZip = path.join(vendorDir, 'Signed-Driver-v24.12.24-x64.zip');
  const nefZip = path.join(vendorDir, 'nefcon_v1.21.1.zip');
  const drvDir = path.join(vendorDir, 'driver');
  const nefDir = path.join(vendorDir, 'nefcon');
  const vddUrl = env.ONESTAGE_VDD_ZIP_URL || VDD_ZIP_URL;
  const nefUrl = env.ONESTAGE_NEFCON_ZIP_URL || NEFCON_ZIP_URL;

  try {
    await downloadFile(vddUrl, vddZip, fetchFn);
    await downloadFile(nefUrl, nefZip, fetchFn);

    fs.rmSync(drvDir, { recursive: true, force: true });
    fs.rmSync(nefDir, { recursive: true, force: true });
    fs.mkdirSync(drvDir, { recursive: true });
    fs.mkdirSync(nefDir, { recursive: true });

    extractZip(fs.readFileSync(vddZip), drvDir, { stripTopLevel: false });
    extractZip(fs.readFileSync(nefZip), nefDir, { stripTopLevel: false });
  } catch (err) {
    return { ok: false, code: 'DISPLAY_INSTALL_DOWNLOAD_FAILED', error: `下載或解壓虛擬螢幕驅動失敗：${err?.message || err}` };
  }

  const infPath = findFileRecursive(drvDir, (_full, name) => name.toLowerCase() === 'mttvdd.inf')[0] || '';
  const xmlSrc = findFileRecursive(drvDir, (_full, name) => name.toLowerCase() === 'vdd_settings.xml')[0] || '';
  const nefconExe = pickNefconExe(nefDir);

  if (!infPath || !nefconExe) {
    return {
      ok: false,
      code: 'DISPLAY_INSTALL_PACKAGE_INVALID',
      error: '下載的驅動套件內容不完整（找不到 MttVDD.inf 或 nefconw.exe）'
    };
  }

  const taskPath = path.join(vendorDir, 'install-task.json');
  const resultPath = path.join(vendorDir, 'install-result.json');
  fs.rmSync(resultPath, { force: true });
  safeWriteJson(taskPath, { infPath, xmlSrc, nefconExe, resultPath });

  const params = isPackaged
    ? `--onestage-install-vdd "${taskPath}"`
    : `"${projectRoot}" --onestage-install-vdd "${taskPath}"`;

  const res = await runElevated({
    file: execPath,
    params,
    cwd: path.dirname(execPath),
    timeoutMs: 90000
  });

  if (res?.cancelled) {
    return { ok: false, code: 'DISPLAY_INSTALL_CANCELLED', error: '您已取消系統管理員授權，虛擬螢幕驅動尚未安裝' };
  }

  const taskResult = readJsonOrNull(resultPath);
  if (taskResult?.ok) {
    return { ok: true, error: '', steps: taskResult.steps || [] };
  }

  if (!res?.ok) {
    return {
      ok: false,
      code: 'DISPLAY_INSTALL_FAILED',
      error: taskResult?.error || res?.error || '虛擬螢幕驅動安裝失敗'
    };
  }

  return {
    ok: false,
    code: 'DISPLAY_INSTALL_FAILED',
    error: taskResult?.error || '安裝程序未回報完成狀態，請重試一次'
  };
}
