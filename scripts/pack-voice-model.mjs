/**
 * OneStage (壹舞台) — 離線語音模型 ZIP 打包腳本（純 Node.js，零外部工具）
 * 封裝 models/sherpa-onnx-paraformer-zh-small-2024-03-09/ 核心推理檔（排除 test_wavs/ 與 *.py），
 * 產出 dist/onestage-voice-model-paraformer-zh-small.zip 並以 zip-reader.mjs 自驗與輸出 SHA-256。
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { listZipEntries } from '../src/cartridges/updater/zip-reader.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MODEL_DIR_NAME = 'sherpa-onnx-paraformer-zh-small-2024-03-09';
const SRC_DIR = path.join(ROOT, 'models', MODEL_DIR_NAME);
const OUT_DIR = path.join(ROOT, 'dist');
const OUT_ZIP = path.join(OUT_DIR, 'onestage-voice-model-paraformer-zh-small.zip');
const OUT_SHA = `${OUT_ZIP}.sha256`;

const CORE_FILES = [
  'model.int8.onnx',
  'tokens.txt',
  'config.yaml',
  'am.mvn',
  'README.md'
];

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const raw = e.data;
    const crc = crc32(raw);
    const compressed = e.method === 0 ? raw : zlib.deflateRawSync(raw, { level: 6 });

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(e.method, 8);
    lh.writeUInt16LE(0, 10);
    lh.writeUInt16LE(0x5421, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(compressed.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    localParts.push(lh, nameBuf, compressed);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(e.method, 10);
    ch.writeUInt16LE(0, 12);
    ch.writeUInt16LE(0x5421, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(compressed.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt16LE(0, 30);
    ch.writeUInt16LE(0, 32);
    ch.writeUInt16LE(0, 34);
    ch.writeUInt16LE(0, 36);
    ch.writeUInt32LE(0, 38);
    ch.writeUInt32LE(offset, 42);
    centralParts.push(ch, nameBuf);

    offset += lh.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function main() {
  if (!fs.existsSync(SRC_DIR)) {
    throw new Error(`找不到模型來源目錄: ${SRC_DIR}`);
  }
  const entries = [];
  for (const file of CORE_FILES) {
    const full = path.join(SRC_DIR, file);
    if (!fs.existsSync(full)) {
      if (file === 'README.md' || file === 'am.mvn') continue;
      throw new Error(`缺少必要模型檔: ${full}`);
    }
    const data = fs.readFileSync(full);
    entries.push({ name: `${MODEL_DIR_NAME}/${file}`, data, method: 8 });
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const zipBuf = buildZip(entries);
  fs.writeFileSync(OUT_ZIP, zipBuf);

  const parsed = listZipEntries(zipBuf);
  if (parsed.length !== entries.length) {
    throw new Error(`ZIP 自我驗收失敗：預期 ${entries.length} 項，讀回 ${parsed.length} 項`);
  }

  const sha256 = crypto.createHash('sha256').update(zipBuf).digest('hex');
  fs.writeFileSync(OUT_SHA, `${sha256}  ${path.basename(OUT_ZIP)}\n`, 'utf8');

  console.log(`✅ 模型 ZIP 已打包: ${OUT_ZIP}`);
  console.log(`   大小: ${zipBuf.length} bytes (${(zipBuf.length / 1024 / 1024).toFixed(2)} MB)`);
  console.log(`   項目: ${parsed.map((e) => `${e.name} (${e.uncompressedSize}B)`).join(', ')}`);
  console.log(`   SHA-256: ${sha256}`);
}

main();
