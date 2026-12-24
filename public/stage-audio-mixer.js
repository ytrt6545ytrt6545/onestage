/**
 * OneStage (壹舞台) — 舞台前端 150ms 平滑音量混音器（Ticket 05）
 * 涵蓋 <video> 與 Shotbox 背景 <audio>：支援插話降音（Ducking）、總靜音與淡出暫停防爆音。
 */

export function createStageAudioMixer() {
  const animIds = new WeakMap();

  function cancelFade(el) {
    const id = animIds.get(el);
    if (id) {
      cancelAnimationFrame(id);
      animIds.delete(el);
    }
  }

  function fadeVolumeTo(el, targetVol, durationMs = 150, onDone = null) {
    if (!el) return;
    cancelFade(el);
    const goal = Math.max(0, Math.min(1, Number(targetVol) || 0));
    const start = Number.isFinite(el.volume) ? el.volume : goal;
    const dur = Math.max(0, Number(durationMs) || 0);

    if (dur <= 0 || Math.abs(goal - start) < 0.005) {
      el.volume = goal;
      onDone?.();
      return;
    }

    const t0 = performance.now();
    const step = (now) => {
      const ratio = Math.min(1, Math.max(0, (now - t0) / dur));
      el.volume = Math.max(0, Math.min(1, start + (goal - start) * ratio));
      if (ratio < 1) {
        animIds.set(el, requestAnimationFrame(step));
      } else {
        animIds.delete(el);
        onDone?.();
      }
    };
    animIds.set(el, requestAnimationFrame(step));
  }

  function syncElement(el, { shouldPlay, targetGain, muted, fadeMs, resetOnStop = false }) {
    if (!el) return;
    if (muted) {
      cancelFade(el);
      el.muted = true;
      el.volume = 0;
      if (!shouldPlay && !el.paused) {
        el.pause();
        if (resetOnStop) el.currentTime = 0;
      } else if (shouldPlay && el.paused) {
        el.play().catch(() => {});
      }
      return;
    }

    el.muted = false;
    if (shouldPlay) {
      if (el.paused) {
        el.volume = 0;
        el.play()
          .then(() => fadeVolumeTo(el, targetGain, fadeMs))
          .catch(() => {
            el.muted = true;
            el.play().catch(() => {});
          });
      } else {
        fadeVolumeTo(el, targetGain, fadeMs);
      }
    } else if (!el.paused) {
      fadeVolumeTo(el, 0, fadeMs, () => {
        el.pause();
        if (resetOnStop) el.currentTime = 0;
      });
    } else {
      cancelFade(el);
    }
  }

  function syncMedia({ layerVideo, layerBgAudio, stageAudio, pgmShouldPlay, bgShouldPlay }) {
    const audio = stageAudio || { muted: false, effectiveGain: 1, fadeMs: 150 };
    const targetGain = Math.max(0, Math.min(1, Number(audio.effectiveGain ?? 1)));
    const muted = Boolean(audio.muted);
    const fadeMs = Number.isFinite(Number(audio.fadeMs)) ? Number(audio.fadeMs) : 150;

    if (layerVideo) {
      syncElement(layerVideo, { shouldPlay: Boolean(pgmShouldPlay), targetGain, muted, fadeMs, resetOnStop: false });
    }
    if (layerBgAudio) {
      syncElement(layerBgAudio, { shouldPlay: Boolean(bgShouldPlay), targetGain, muted, fadeMs, resetOnStop: true });
    }
  }

  return { syncMedia, fadeVolumeTo };
}
