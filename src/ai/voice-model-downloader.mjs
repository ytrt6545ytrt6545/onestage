/**
 * OneStage (壹舞台) — 離線中文語音模型按需下載與 SHA-256 校驗引擎
 * - 避免將 ~71 MB 模型塞進安裝檔；需要語音控場時再從自家 GitHub Release 按需下載
 * - 純 Node.js（fetch 串流 + crypto SHA-256 + zip-reader.mjs extractZip），零外部腳本
 * - 可透過 ONESTAGE_VOICE_MODEL_URL / ONESTAGE_VOICE_MODEL_SHA256 覆寫（供測試與內網）
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { extractZip } from '../cartridges/updater/zip-reader.mjs';

export const DEFAULT_VOICE_MODEL = Object.freeze({
  id: 'sherpa-onnx-paraformer-zh-small-2024-03-09',
  fileName: 'onestage-voice-model-paraformer-zh-small.zip',
  url: 'https://github.com/ytrt6545ytrt6545/onestage/releases/download/v1.0.0/onestage-voice-model-paraformer-zh-small.zip',
  sha256: 'f305bb6b7ed54654f8406453290794a2e036ab2d49bc4da34c6c7a927ba7e6a0',
  approxSizeBytes: 74197165
});

function hasValidModelFiles(modelDir) {
  if (!modelDir || !fs.existsSync(modelDir)) return false;
  const tokens = path.join(modelDir, 'tokens.txt');
  const int8 = path.join(modelDir, 'model.int8.onnx');
  const fp32 = path.join(modelDir, 'model.onnx');
  return fs.existsSync(tokens) && (fs.existsSync(int8) || fs.existsSync(fp32));
}

export function createVoiceModelDownloader({
  modelsDir,
  modelSpec = DEFAULT_VOICE_MODEL,
  env = process.env,
  onModelReady = null
} = {}) {
  const targetDir = path.join(modelsDir, modelSpec.id);
  const url = env.ONESTAGE_VOICE_MODEL_URL || modelSpec.url;
  const expectedSha256 = String(env.ONESTAGE_VOICE_MODEL_SHA256 || modelSpec.sha256 || '').trim().toLowerCase();

  let state = {
    phase: hasValidModelFiles(targetDir) ? 'ready' : 'missing', // missing | downloading | verifying | extracting | ready | error
    downloadedBytes: 0,
    totalBytes: modelSpec.approxSizeBytes || 0,
    percent: hasValidModelFiles(targetDir) ? 100 : 0,
    error: ''
  };
  let activePromise = null;

  function getStatus() {
    const available = hasValidModelFiles(targetDir);
    if (available && state.phase !== 'downloading' && state.phase !== 'verifying' && state.phase !== 'extracting') {
      state.phase = 'ready';
      state.percent = 100;
      state.error = '';
    } else if (!available && state.phase === 'ready') {
      state.phase = 'missing';
      state.percent = 0;
    }
    return {
      ok: true,
      available,
      modelId: modelSpec.id,
      fileName: modelSpec.fileName,
      modelsDir,
      targetDir,
      url,
      phase: state.phase,
      downloadedBytes: state.downloadedBytes,
      totalBytes: state.totalBytes,
      percent: state.percent,
      error: state.error
    };
  }

  async function runDownload(fetchFn) {
    const tmpRoot = path.join(modelsDir, '.tmp_voice_model');
    const tmpZip = path.join(tmpRoot, modelSpec.fileName);
    const tmpExtract = path.join(tmpRoot, 'extracted');

    try {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
      fs.mkdirSync(tmpRoot, { recursive: true });
      state = { phase: 'downloading', downloadedBytes: 0, totalBytes: modelSpec.approxSizeBytes || 0, percent: 0, error: '' };

      const res = await fetchFn(url, { headers: { 'User-Agent': 'onestage-voice-model-downloader' } });
      if (!res.ok) throw new Error(`下載失敗 (HTTP ${res.status})`);
      const contentLen = Number(res.headers?.get?.('content-length') || 0);
      if (contentLen > 0) state.totalBytes = contentLen;

      const hash = crypto.createHash('sha256');
      const ws = fs.createWriteStream(tmpZip);
      let downloaded = 0;

      if (res.body && typeof res.body.getReader === 'function') {
        const nodeStream = Readable.fromWeb(res.body);
        for await (const chunk of nodeStream) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          downloaded += buf.length;
          hash.update(buf);
          if (!ws.write(buf)) await new Promise((resolve) => ws.once('drain', resolve));
          state.downloadedBytes = downloaded;
          state.percent = state.totalBytes > 0 ? Math.min(99, Math.round((downloaded / state.totalBytes) * 100)) : 0;
        }
      } else {
        const buf = Buffer.from(await res.arrayBuffer());
        downloaded = buf.length;
        hash.update(buf);
        ws.write(buf);
        state.downloadedBytes = downloaded;
        state.totalBytes = downloaded;
        state.percent = 99;
      }

      await new Promise((resolve, reject) => {
        ws.on('finish', resolve);
        ws.on('error', reject);
        ws.end();
      });

      state.phase = 'verifying';
      const actualSha = hash.digest('hex').toLowerCase();
      if (expectedSha256 && actualSha !== expectedSha256) {
        throw new Error(`SHA-256 校驗失敗（預期 ${expectedSha256.slice(0, 12)}…，實際 ${actualSha.slice(0, 12)}…）`);
      }

      state.phase = 'extracting';
      fs.mkdirSync(tmpExtract, { recursive: true });
      const zipBuf = fs.readFileSync(tmpZip);
      extractZip(zipBuf, tmpExtract, { stripTopLevel: true });

      if (!hasValidModelFiles(tmpExtract)) {
        throw new Error('模型壓縮包缺少 model.int8.onnx 或 tokens.txt');
      }

      fs.rmSync(targetDir, { recursive: true, force: true });
      fs.mkdirSync(modelsDir, { recursive: true });
      fs.cpSync(tmpExtract, targetDir, { recursive: true });

      if (typeof onModelReady === 'function') onModelReady(targetDir);
      state = { phase: 'ready', downloadedBytes: downloaded, totalBytes: downloaded, percent: 100, error: '' };
      return getStatus();
    } catch (err) {
      state = {
        phase: 'error',
        downloadedBytes: state.downloadedBytes,
        totalBytes: state.totalBytes,
        percent: 0,
        error: String(err?.message || err)
      };
      return { ...getStatus(), ok: false };
    } finally {
      try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
    }
  }

  function startDownload({ fetchFn = globalThis.fetch, wait = false } = {}) {
    if (hasValidModelFiles(targetDir)) {
      state = { ...state, phase: 'ready', percent: 100, error: '' };
      return Promise.resolve(getStatus());
    }
    if (!activePromise) {
      activePromise = runDownload(fetchFn).finally(() => {
        activePromise = null;
      });
    }
    if (wait) return activePromise;
    return Promise.resolve(getStatus());
  }

  return { getStatus, startDownload, isAvailable: () => hasValidModelFiles(targetDir), targetDir };
}
