/**
 * OneStage (壹舞台) — 純 Node.js ZIP 解壓（只用 Buffer + zlib；T-07）
 * 取代舊版外部腳本解壓（舊專案 updater.mjs L311–L319），防毒零誤殺。
 * 支援 stored(0) / deflate(8)；拒絕加密、ZIP64、含 `..` 或磁碟機代號的路徑（zip-slip 防護），並驗證 CRC32 與大小。
 */

import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeEntryPath } from '../../core/updater-logic.mjs';

const SIG_EOCD = 0x06054b50;
const SIG_CEN = 0x02014b50;
const SIG_LOC = 0x04034b50;
export const MAX_TOTAL_BYTES = 512 * 1024 * 1024;

let CRC_TABLE = null;
export function crc32(buf) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** 讀取中央目錄，回傳條目清單（不解壓）。 */
export function listZipEntries(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw new Error('ZIP 檔案過小或格式錯誤');
  let eocd = -1;
  const min = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === SIG_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('找不到 ZIP 結尾記錄（檔案毀損或非 ZIP）');
  const total = buf.readUInt16LE(eocd + 10);
  const cenOff = buf.readUInt32LE(eocd + 16);
  if (total === 0xffff || cenOff === 0xffffffff) throw new Error('不支援 ZIP64');
  const entries = [];
  let p = cenOff;
  for (let i = 0; i < total; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== SIG_CEN) throw new Error('ZIP 中央目錄毀損');
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    entries.push({ name, flags, method, crc, compSize, size, localOffset, isDir: name.endsWith('/') });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** 解出單一條目內容。 */
export function readZipEntry(buf, entry) {
  if (entry.flags & 1) throw new Error(`不支援加密條目: ${entry.name}`);
  const o = entry.localOffset;
  if (o + 30 > buf.length || buf.readUInt32LE(o) !== SIG_LOC) throw new Error(`ZIP 本地標頭毀損: ${entry.name}`);
  const start = o + 30 + buf.readUInt16LE(o + 26) + buf.readUInt16LE(o + 28);
  const raw = buf.subarray(start, start + entry.compSize);
  let data;
  if (entry.method === 0) data = Buffer.from(raw);
  else if (entry.method === 8) data = zlib.inflateRawSync(raw);
  else throw new Error(`不支援的壓縮方式 ${entry.method}: ${entry.name}`);
  if (data.length !== entry.size) throw new Error(`解壓大小不符: ${entry.name}`);
  if (crc32(data) !== entry.crc) throw new Error(`CRC32 校驗失敗: ${entry.name}`);
  return data;
}

/**
 * 解壓到目的目錄。
 * @param {Buffer} buf
 * @param {string} destDir
 * @param {{ stripTopLevel?: boolean, filter?: (rel: string) => boolean }} [opts]
 * @returns {{ written: string[], skipped: string[] }}
 */
export function extractZip(buf, destDir, { stripTopLevel = true, filter = () => true } = {}) {
  const entries = listZipEntries(buf);
  const totalBytes = entries.reduce((s, e) => s + e.size, 0);
  if (totalBytes > MAX_TOTAL_BYTES) throw new Error('更新包解壓後過大，已拒絕');
  const files = entries.filter((e) => !e.isDir);
  let prefix = '';
  if (stripTopLevel && files.length) {
    const tops = new Set(files.map((e) => normalizeEntryPath(e.name)?.split('/')[0]));
    const allNested = files.every((e) => (normalizeEntryPath(e.name) || '').includes('/'));
    if (tops.size === 1 && allNested && !tops.has(undefined)) prefix = `${[...tops][0]}/`;
  }
  const root = path.resolve(destDir);
  const written = [];
  const skipped = [];
  for (const e of files) {
    const norm = normalizeEntryPath(e.name);
    if (!norm) throw new Error(`ZIP 含不安全路徑，已拒絕: ${e.name}`);
    const rel = prefix && norm.startsWith(prefix) ? norm.slice(prefix.length) : norm;
    if (!rel || !filter(rel)) { skipped.push(rel || norm); continue; }
    const target = path.resolve(root, rel);
    if (target !== root && !target.startsWith(root + path.sep)) throw new Error(`ZIP 路徑逃逸，已拒絕: ${e.name}`);
    const data = readZipEntry(buf, e);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
    written.push(rel);
  }
  return { written, skipped };
}
