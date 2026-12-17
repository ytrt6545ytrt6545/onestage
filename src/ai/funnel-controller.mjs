/**
 * OneStage (壹舞台) — Tailscale Funnel 對外 HTTPS 通道控制器 (0 .bat / 0 .ps1)
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export function parseFunnelStatusJson(rawJson, port = 8892) {
  if (!rawJson || typeof rawJson !== 'object') {
    return { enabled: false, url: '' };
  }
  const allow = rawJson.AllowFunnel || {};
  const web = rawJson.Web || {};
  for (const [hostPort, isAllowed] of Object.entries(allow)) {
    if (!isAllowed) continue;
    const proxy = web?.[hostPort]?.Handlers?.['/']?.Proxy || '';
    if (proxy.includes(`:${port}`)) {
      const host = hostPort.replace(/:443$/, '');
      return { enabled: true, url: `https://${host}` };
    }
  }
  return { enabled: false, url: '' };
}

export function createFunnelController({ getPort = () => 8892 } = {}) {
  async function getStatus() {
    const port = getPort();
    try {
      const { stdout } = await execFileAsync('tailscale', ['funnel', 'status', '--json'], { timeout: 6000 });
      const parsed = parseFunnelStatusJson(JSON.parse(stdout || '{}'), port);
      return { ok: true, available: true, ...parsed };
    } catch (err) {
      return {
        ok: true,
        available: false,
        enabled: false,
        url: '',
        error: err?.message || 'Tailscale 尚未就緒'
      };
    }
  }

  async function setEnabled(enabled) {
    const port = getPort();
    const args = enabled
      ? ['funnel', '--bg', String(port)]
      : ['funnel', '--https=443', 'off'];
    await execFileAsync('tailscale', args, { timeout: 12000 });
    return getStatus();
  }

  return {
    getStatus,
    setEnabled
  };
}
