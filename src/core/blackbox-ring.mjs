/**
 * OneStage (壹舞台) — 0-DOM 超輕量環形黑盒子引擎 (< 5 MB RAM, 0 平時硬碟寫入)
 * - 事件軌：保留最近 5 分鐘（且最多 1000 筆）操作、狀態版本與錯誤日誌
 * - 畫面軌：保留最近 6 段 × 10 秒 = 60 秒獨立可播放 WebM 視訊記憶體區塊（硬上限 5 MB）
 * - 打包器：內建純 Node Buffer 標準 ZIP 封裝器（無外部套件依賴、零 PowerShell）
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * 將多筆 { name: string, data: Buffer | string } 封裝為標準 ZIP 二進位 Buffer (STORE 模式零 CPU 開銷)
 */
export function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8');
    const dataBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), 'utf8');
    const crc = crc32(dataBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(0, 8); // STORE
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, dataBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(dataBuf.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + dataBuf.length;
  }

  const centralSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

export function createBlackboxRing({
  maxEventAgeMs = 5 * 60 * 1000,
  maxEvents = 1000,
  maxVideoSegments = 12,
  maxVideoBytes = 5 * 1024 * 1024,
  now = () => Date.now()
} = {}) {
  const events = [];
  const videoSegments = [];
  let totalVideoBytes = 0;

  function pruneEvents(curMs) {
    const cutoff = curMs - maxEventAgeMs;
    while (events.length > 0 && (events[0].ts < cutoff || events.length > maxEvents)) {
      events.shift();
    }
  }

  function recordEvent(entry) {
    const curMs = now();
    events.push({
      ts: curMs,
      iso: new Date(curMs).toISOString(),
      ...entry
    });
    pruneEvents(curMs);
  }

  function pushVideoSegment(buffer, meta = {}) {
    const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    if (buf.length === 0 || buf.length > maxVideoBytes) return getStats();

    videoSegments.push({
      ts: now(),
      bytes: buf.length,
      durationMs: meta.durationMs || 10000,
      mimeType: meta.mimeType || 'video/webm',
      data: buf
    });
    totalVideoBytes += buf.length;

    while (videoSegments.length > maxVideoSegments || totalVideoBytes > maxVideoBytes) {
      const removed = videoSegments.shift();
      if (removed) totalVideoBytes -= removed.bytes;
    }

    return getStats();
  }

  function getStats() {
    pruneEvents(now());
    return {
      eventCount: events.length,
      videoSegmentCount: videoSegments.length,
      totalVideoBytes,
      coveredSeconds: Math.round(videoSegments.reduce((acc, s) => acc + s.durationMs, 0) / 1000)
    };
  }

  function exportBundleZip({ stateSnapshot, stagePngBuffer, reason = '' } = {}) {
    const curMs = now();
    pruneEvents(curMs);
    const stats = getStats();

    const reportLines = [
      '# OneStage (壹舞台) 黑盒子一鍵診斷報告',
      `- 產生時間: ${new Date(curMs).toISOString()}`,
      `- 觸發備註: ${reason || '(使用者手動觸發)'}`,
      `- 事件筆數 (最近 5 分鐘): ${stats.eventCount}`,
      `- 畫面錄影分段 (最近 60 秒): ${stats.videoSegmentCount} 段 (${(stats.totalVideoBytes / 1024).toFixed(1)} KB, 涵蓋約 ${stats.coveredSeconds} 秒)`,
      `- 當前播出 (PGM): ${stateSnapshot?.pgm?.type || 'idle'} — ${stateSnapshot?.pgm?.title || ''}`,
      `- 當前預覽 (PVW): ${stateSnapshot?.pvw?.type || 'idle'} — ${stateSnapshot?.pvw?.title || ''}`,
      `- 系統記憶體遙測: ${stateSnapshot?.telemetry?.totalMemoryMB || 0} MB`
    ];

    const files = [
      { name: 'report.md', data: reportLines.join('\n') + '\n' },
      { name: 'state-snapshot.json', data: JSON.stringify(stateSnapshot || {}, null, 2) },
      { name: 'events-5min.jsonl', data: events.map((e) => JSON.stringify(e)).join('\n') + '\n' }
    ];

    if (Buffer.isBuffer(stagePngBuffer) && stagePngBuffer.length > 0) {
      files.push({ name: 'stage-snapshot.png', data: stagePngBuffer });
    }

    videoSegments.forEach((seg, idx) => {
      const seq = String(idx + 1).padStart(2, '0');
      files.push({ name: `video-60s/segment-${seq}.webm`, data: seg.data });
    });

    return {
      zipBuffer: buildZipBuffer(files),
      stats,
      fileCount: files.length
    };
  }

  return {
    recordEvent,
    pushVideoSegment,
    getStats,
    exportBundleZip
  };
}
