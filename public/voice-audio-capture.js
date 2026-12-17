/**
 * OneStage (壹舞台) — 瀏覽器 Web Audio 16-bit WAV 錄音與 0.75 秒靜音自動截斷引擎
 */

export function sensitivityToRmsThreshold(sensitivity = 55) {
  const s = Math.max(10, Math.min(95, Number(sensitivity) || 55));
  return Number((0.008 + Math.pow((100 - s) / 90, 2.2) * 0.275).toFixed(4));
}

export function encodeWavFromFloat32(samples, sampleRate) {
  const dataBytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let pos = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(pos, Math.round(s * 32767), true);
    pos += 2;
  }
  return new Uint8Array(buf);
}

export function uint8ToBase64(bytes) {
  let bin = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(bin);
}

function mergeChunks(chunks) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/**
 * 單句錄音：偵測開口說話後，停頓 silenceMs (預設 0.8 秒) 自動截斷並回傳 WAV Base64
 */
export async function captureUtteranceWav({
  silenceMs = 750,
  maxMs = 6000,
  waitSpeechMs = 5000,
  rmsThreshold = 0.014,
  signal
} = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: false }
  });
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const processor = ctx.createScriptProcessor(2048, 1, 1);
  const silentSink = ctx.createGain();
  silentSink.gain.value = 0;

  const preRoll = [];
  const speechChunks = [];
  let speechStarted = false;
  let lastVoiceAt = performance.now();
  const startedAt = performance.now();
  let noiseSamples = 0;
  let noiseSum = 0;
  let adaptiveThreshold = rmsThreshold;

  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      try { processor.disconnect(); } catch {}
      try { silentSink.disconnect(); } catch {}
      try { source.disconnect(); } catch {}
      try { stream.getTracks().forEach((t) => t.stop()); } catch {}
      try { ctx.close(); } catch {}
    };

    const finish = (cancelled = false) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (cancelled) {
        reject(new Error('已取消錄音'));
        return;
      }
      if (!speechStarted || speechChunks.length === 0) {
        reject(new Error('未偵測到有效語音'));
        return;
      }
      const merged = mergeChunks(speechChunks);
      if (merged.length < Math.floor(ctx.sampleRate * 0.12)) {
        reject(new Error('語音過短'));
        return;
      }
      resolve(uint8ToBase64(encodeWavFromFloat32(merged, ctx.sampleRate)));
    };

    if (signal) {
      signal.addEventListener('abort', () => finish(true), { once: true });
    }

    processor.onaudioprocess = (ev) => {
      if (settled) return;
      const input = ev.inputBuffer.getChannelData(0);
      const copy = new Float32Array(input.length);
      copy.set(input);

      let sumSq = 0;
      for (let i = 0; i < copy.length; i++) sumSq += copy[i] * copy[i];
      const rms = Math.sqrt(sumSq / copy.length);
      const now = performance.now();

      if (!speechStarted) {
        if (now - startedAt < 180) {
          noiseSum += rms;
          noiseSamples += 1;
          adaptiveThreshold = Math.max(0.010, Math.min(0.045, (noiseSum / noiseSamples) * 2.5));
        }
        preRoll.push(copy);
        if (preRoll.length > 6) preRoll.shift();
        if (rms >= adaptiveThreshold) {
          speechStarted = true;
          lastVoiceAt = now;
          speechChunks.push(...preRoll);
        } else if (now - startedAt >= waitSpeechMs) {
          finish(false);
        }
      } else {
        speechChunks.push(copy);
        if (rms >= adaptiveThreshold) {
          lastVoiceAt = now;
        } else if (now - lastVoiceAt >= silenceMs || now - startedAt >= maxMs) {
          finish(false);
        }
      }
    };

    source.connect(processor);
    processor.connect(silentSink);
    silentSink.connect(ctx.destination);
  });
}

/**
 * 持續喚醒詞監聽（每次停頓 0.8s 自動切出音訊送 callback）
 */
export async function startContinuousVad({
  onUtterance,
  onLevel,
  shouldCapture = () => true,
  silenceMs = 750,
  maxMs = 5500,
  sensitivity = 55
}) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: false }
  });
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const processor = ctx.createScriptProcessor(2048, 1, 1);
  const silentSink = ctx.createGain();
  silentSink.gain.value = 0;

  let rmsThreshold = sensitivityToRmsThreshold(sensitivity);
  const preRoll = [];
  let speechChunks = [];
  let speechStarted = false;
  let consecutiveActiveFrames = 0;
  let lastVoiceAt = 0;
  let speechStartedAt = 0;
  let lastLevelEmitAt = 0;
  let inFlight = false;

  const flushCaptured = (meta = {}) => {
    if (!speechStarted || speechChunks.length === 0 || inFlight) return false;
    const captured = mergeChunks(speechChunks);
    speechStarted = false;
    consecutiveActiveFrames = 0;
    speechChunks = [];
    if (captured.length >= ctx.sampleRate * 0.15) {
      inFlight = true;
      const b64 = uint8ToBase64(encodeWavFromFloat32(captured, ctx.sampleRate));
      Promise.resolve(onUtterance(b64, meta)).finally(() => { inFlight = false; });
      return true;
    }
    return false;
  };

  processor.onaudioprocess = (ev) => {
    const input = ev.inputBuffer.getChannelData(0);
    const copy = new Float32Array(input.length);
    copy.set(input);

    let sumSq = 0;
    for (let i = 0; i < copy.length; i++) sumSq += copy[i] * copy[i];
    const rms = Math.sqrt(sumSq / copy.length);
    const now = performance.now();

    if (typeof onLevel === 'function' && now - lastLevelEmitAt >= 60) {
      lastLevelEmitAt = now;
      onLevel(rms, rmsThreshold);
    }

    if (!shouldCapture()) return;

    if (!speechStarted) {
      preRoll.push(copy);
      if (preRoll.length > 5) preRoll.shift();
      if (rms >= rmsThreshold) {
        consecutiveActiveFrames += 1;
        // 至少連續 3 幀 (~130ms) 高於門檻才認定開口，徹底過濾短暫環境雜音
        if (consecutiveActiveFrames >= 3) {
          speechStarted = true;
          speechStartedAt = now;
          lastVoiceAt = now;
          speechChunks = [...preRoll];
        }
      } else {
        consecutiveActiveFrames = 0;
      }
    } else {
      speechChunks.push(copy);
      if (rms >= rmsThreshold) {
        lastVoiceAt = now;
      } else if ((now - lastVoiceAt >= silenceMs || now - speechStartedAt >= maxMs) && !inFlight) {
        flushCaptured({ reason: 'silence' });
      }
    }
  };

  source.connect(processor);
  processor.connect(silentSink);
  silentSink.connect(ctx.destination);

  return {
    setSensitivity: (val) => {
      rmsThreshold = sensitivityToRmsThreshold(val);
    },
    getThreshold: () => rmsThreshold,
    flushNow: (meta = {}) => flushCaptured({ reason: 'manual', ...meta }),
    stop: () => {
      try { processor.disconnect(); } catch {}
      try { silentSink.disconnect(); } catch {}
      try { source.disconnect(); } catch {}
      try { stream.getTracks().forEach((t) => t.stop()); } catch {}
      try { ctx.close(); } catch {}
    }
  };
}
