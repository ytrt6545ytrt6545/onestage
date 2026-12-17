/**
 * OneStage (壹舞台) — 視窗 WGC 串流來源 ID 解析器（FIFO 排隊，避免 desktopCapturer 併發互撞）
 */

export function createMediaSourceResolver({ desktopCapturer }) {
  let capturerQueue = Promise.resolve();

  return function resolveWindowMediaSourceId(hwnd) {
    const run = async () => {
      if (!hwnd) return '';
      const prefix = `window:${hwnd}:`;
      for (let attempt = 0; attempt < 12; attempt++) {
        try {
          const sources = await desktopCapturer.getSources({
            types: ['window'],
            thumbnailSize: { width: 0, height: 0 }
          });
          const hit = sources.find((s) => s.id.startsWith(prefix));
          if (hit) return hit.id;
        } catch {}
        await new Promise((r) => setTimeout(r, 80));
      }
      return '';
    };
    const next = capturerQueue.then(run, run);
    capturerQueue = next.catch(() => {});
    return next;
  };
}
