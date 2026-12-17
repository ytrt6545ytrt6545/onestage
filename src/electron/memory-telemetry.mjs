/**
 * OneStage (壹舞台) — 主進程記憶體遙測（Electron 全進程 private / working set 寫入單一狀態樹）
 */

export function createMemoryTelemetry({ app, blackbox, store }) {
  return function refreshMemoryTelemetry() {
    try {
      const metrics = app.getAppMetrics();
      let workingSetKB = 0;
      let privateKB = 0;
      for (const m of metrics) {
        workingSetKB += m.memory?.workingSetSize || 0;
        privateKB += m.memory?.privateBytes || 0;
      }
      const workingSetMB = Math.round(workingSetKB / 1024);
      const privateMB = privateKB > 0 ? Math.round(privateKB / 1024) : workingSetMB;
      const bbStats = blackbox.getStats();
      store.updateTelemetry({
        electronMemoryMB: privateMB,
        workingSetMemoryMB: workingSetMB,
        totalMemoryMB: privateMB,
        processCount: metrics.length,
        blackboxBytes: bbStats.totalVideoBytes,
        blackboxChunks: bbStats.videoSegmentCount
      });
    } catch {}
  };
}
