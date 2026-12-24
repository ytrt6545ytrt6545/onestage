/**
 * OneStage (壹舞台) — 本機離線中文語音辨識引擎 (0 API Key / sherpa-onnx-node)
 * - 懶加載 Paraformer 中文小型模型，不佔用冷啟動時間
 * - 支援任意 WAV 格式（自動透過 LinearResampler 轉為 16kHz 單聲道）
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function resolveModelFiles(modelsRoot) {
  const candidates = [
    path.join(modelsRoot, 'sherpa-onnx-paraformer-zh-small-2024-03-09'),
    path.join(modelsRoot, 'paraformer-zh-small')
  ];

  for (const dir of candidates) {
    if (!fs.existsSync(dir)) continue;
    const tokens = path.join(dir, 'tokens.txt');
    const int8Model = path.join(dir, 'model.int8.onnx');
    const fp32Model = path.join(dir, 'model.onnx');
    const model = fs.existsSync(int8Model) ? int8Model : (fs.existsSync(fp32Model) ? fp32Model : null);
    if (model && fs.existsSync(tokens)) {
      return { dir, model, tokens };
    }
  }
  return null;
}

/**
 * 解析標準 PCM WAV Buffer 為 { sampleRate, samples: Float32Array }（0 暫存檔、極速低延遲）
 */
export function parsePcmWavBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 44) {
    throw new Error('無效的 WAV 音訊資料');
  }
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('非標準 RIFF/WAVE 格式');
  }

  let offset = 12;
  let channels = 1;
  let sampleRate = 16000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;

    if (chunkId === 'fmt ' && chunkSize >= 16) {
      channels = buf.readUInt16LE(bodyStart + 2);
      sampleRate = buf.readUInt32LE(bodyStart + 4);
      bitsPerSample = buf.readUInt16LE(bodyStart + 14);
    } else if (chunkId === 'data') {
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, buf.length - bodyStart);
      break;
    }

    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || dataSize <= 0) {
    throw new Error('WAV 檔缺少音訊資料區段');
  }

  const bytesPerSample = bitsPerSample / 8;
  const totalFrames = Math.floor(dataSize / (bytesPerSample * channels));
  const samples = new Float32Array(totalFrames);

  for (let i = 0; i < totalFrames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) {
      const pos = dataOffset + (i * channels + c) * bytesPerSample;
      if (bitsPerSample === 16) {
        sum += buf.readInt16LE(pos) / 32768;
      } else if (bitsPerSample === 32) {
        sum += buf.readFloatLE(pos);
      } else {
        sum += (buf.readUInt8(pos) - 128) / 128;
      }
    }
    samples[i] = sum / channels;
  }

  return { sampleRate, samples };
}

export function createVoiceSttService({ modelsDir }) {
  let sherpa = null;
  let recognizer = null;

  function isAvailable() {
    return Boolean(resolveModelFiles(modelsDir));
  }

  function ensureRecognizer() {
    if (recognizer) return recognizer;
    const files = resolveModelFiles(modelsDir);
    if (!files) {
      throw new Error(`找不到離線中文語音模型 (請確認 ${modelsDir})`);
    }
    if (!sherpa) {
      sherpa = require('sherpa-onnx-node');
    }
    recognizer = new sherpa.OfflineRecognizer({
      featConfig: {
        sampleRate: 16000,
        featureDim: 80
      },
      modelConfig: {
        paraformer: {
          model: files.model
        },
        tokens: files.tokens,
        numThreads: 2,
        provider: 'cpu',
        debug: 0
      }
    });
    return recognizer;
  }

  /**
   * 裁剪前後長靜音並將峰值音量正規化至 0.85，提升短口令辨識率
   */
  function trimSilenceAndNormalize(samples, sampleRate = 16000) {
    if (!samples || samples.length === 0) return samples;
    let peak = 0;
    for (let i = 0; i < samples.length; i++) {
      const a = Math.abs(samples[i]);
      if (a > peak) peak = a;
    }
    if (peak < 1e-4) return samples;

    const threshold = Math.max(0.012, peak * 0.06);
    const pad = Math.floor(sampleRate * 0.12);
    let start = 0;
    while (start < samples.length && Math.abs(samples[start]) < threshold) start++;
    let end = samples.length - 1;
    while (end > start && Math.abs(samples[end]) < threshold) end--;

    start = Math.max(0, start - pad);
    end = Math.min(samples.length - 1, end + pad);

    const trimmed = samples.slice(start, end + 1);
    const gain = peak > 0.01 ? 0.85 / peak : 1;
    const out = new Float32Array(trimmed.length);
    for (let i = 0; i < trimmed.length; i++) {
      out[i] = Math.max(-1, Math.min(1, trimmed[i] * gain));
    }
    return out;
  }

  function transcribeWavBuffer(wavBuffer) {
    const rec = ensureRecognizer();
    const { sampleRate, samples } = parsePcmWavBuffer(wavBuffer);

    let pcm = samples;
    if (sampleRate !== 16000 && sherpa.LinearResampler) {
      const resampler = new sherpa.LinearResampler(sampleRate, 16000, 1, 20);
      pcm = resampler.resample(samples, true);
    }
    pcm = trimSilenceAndNormalize(pcm, 16000);

    const stream = rec.createStream();
    stream.acceptWaveform({ sampleRate: 16000, samples: pcm });
    rec.decode(stream);
    const result = rec.getResult(stream);
    const text = (result?.text || '').trim();
    return { text, sampleRate, durationSec: Number((samples.length / sampleRate).toFixed(2)) };
  }

  /**
   * 將 Float32 單聲道 PCM 封裝成 16-bit WAV Buffer（供測試或存檔）
   */
  function encodePcm16Wav(samples, sampleRate = 16000) {
    const dataBytes = samples.length * 2;
    const buf = Buffer.alloc(44 + dataBytes);
    buf.write('RIFF', 0);
    buf.writeUInt32LE(36 + dataBytes, 4);
    buf.write('WAVE', 8);
    buf.write('fmt ', 12);
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20);
    buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(sampleRate, 24);
    buf.writeUInt32LE(sampleRate * 2, 28);
    buf.writeUInt16LE(2, 32);
    buf.writeUInt16LE(16, 34);
    buf.write('data', 36);
    buf.writeUInt32LE(dataBytes, 40);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
    }
    return buf;
  }

  function resetCache() {
    recognizer = null;
  }

  return {
    isAvailable,
    resetCache,
    getModelsDir: () => modelsDir,
    transcribeWavBuffer,
    encodePcm16Wav
  };
}
