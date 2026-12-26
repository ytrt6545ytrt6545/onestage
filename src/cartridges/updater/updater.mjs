/**
 * OneStage (壹舞台) — 自動版本檢測與一鍵更新卡匣（T-07）
 * 1:1 對照舊專案 ppt-stage-deck/src/core/updater.mjs（L31–L370）：Git 直連拉取 + 免安裝 ZIP 熱覆蓋雙軌。
 * 與舊版差異（皆為防毒／可測性要求）：
 *   - ZIP 解壓改用純 Node.js（zip-reader.mjs），不呼叫任何外部腳本直譯器；
 *   - Git 以 execFile('git') 直接執行，不經 cmd.exe；
 *   - 端點可注入（endpoint / apiBase / rawBase / fetchFn），供測試與企業內網使用；
 *   - 所有網路失敗（斷網／500／逾時）靜默降級為 { ok:false }，絕不拋例外。
 * 🛡️ 更新覆蓋時由 shouldCopyInZip 絕對保護 data/、.env、logs/ 等。
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import {
  DEFAULT_UPDATE_REPO,
  compareSemver,
  shouldCopyInZip,
  parseReleaseJson,
  parsePackageJsonFallback,
  degradedResult
} from '../../core/updater-logic.mjs';
import { extractZip } from './zip-reader.mjs';
import { downloadAndLaunchInstaller } from './installer-downloader.mjs';

const UA = 'onestage-updater';

export class Updater {
  /**
   * @param {object} o
   * @param {string} o.projectRoot 安裝根目錄（讀 package.json 版本、被覆蓋的目標）
   * @param {string} [o.repo] 'owner/repo'
   * @param {string} [o.endpoint] 自訂 Release JSON 端點（完整 URL，取代 GitHub API）
   * @param {string} [o.apiBase] GitHub API 根（預設 https://api.github.com）
   * @param {string} [o.rawBase] raw 根（預設 https://raw.githubusercontent.com）
   * @param {number} [o.timeoutMs] 單次請求逾時（預設 8000）
   */
  constructor({
    projectRoot,
    repo = DEFAULT_UPDATE_REPO,
    endpoint = '',
    apiBase = 'https://api.github.com',
    rawBase = 'https://raw.githubusercontent.com',
    timeoutMs = 8000,
    downloadDir = '',
    downloadTimeoutMs = 300000,
    isPackaged = false,
    openExternalFn = null,
    onProgress = null,
    launchInstallerFn = null,
    canInstallNowFn = null,
    onBeforeQuitForUpdate = null
  } = {}) {
    this.projectRoot = projectRoot || process.cwd();
    this.repo = repo;
    this.endpoint = endpoint;
    this.apiBase = apiBase.replace(/\/+$/, '');
    this.rawBase = rawBase.replace(/\/+$/, '');
    this.timeoutMs = timeoutMs;
    this.downloadDir = downloadDir;
    this.downloadTimeoutMs = downloadTimeoutMs;
    this.isPackaged = Boolean(isPackaged);
    this.openExternalFn = typeof openExternalFn === 'function' ? openExternalFn : null;
    this.onProgress = typeof onProgress === 'function' ? onProgress : null;
    this.launchInstallerFn = typeof launchInstallerFn === 'function' ? launchInstallerFn : null;
    this.canInstallNowFn = typeof canInstallNowFn === 'function' ? canInstallNowFn : null;
    this.onBeforeQuitForUpdate = typeof onBeforeQuitForUpdate === 'function' ? onBeforeQuitForUpdate : null;
    this.cachedUpdate = null;
    this.lastCheckTime = 0;
    this._busy = false;
  }

  getCurrentVersion() {
    try {
      const pkgPath = path.join(this.projectRoot, 'package.json');
      if (fs.existsSync(pkgPath)) return JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version || '1.0.0';
    } catch {}
    return '1.0.0';
  }

  _signal() {
    return AbortSignal.timeout ? AbortSignal.timeout(this.timeoutMs) : undefined;
  }

  async checkUpdate({ force = false, fetchFn = globalThis.fetch } = {}) {
    const now = Date.now();
    const currentVersion = this.getCurrentVersion();
    if (!force && this.cachedUpdate && now - this.lastCheckTime < 60000) {
      return { ...this.cachedUpdate, currentVersion, hasUpdate: compareSemver(this.cachedUpdate.latestVersion, currentVersion) > 0 };
    }
    const apiUrl = this.endpoint || `${this.apiBase}/repos/${this.repo}/releases/latest`;
    try {
      const res = await fetchFn(apiUrl, { headers: { 'User-Agent': UA, Accept: 'application/vnd.github.v3+json' }, signal: this._signal() });
      if (!res.ok) {
        if (res.status === 404 && !this.endpoint) {
          const rawRes = await fetchFn(`${this.rawBase}/${this.repo}/master/package.json`, { headers: { 'User-Agent': UA }, signal: this._signal() });
          if (rawRes.ok) {
            const result = parsePackageJsonFallback(await rawRes.json(), { repo: this.repo, currentVersion });
            this.cachedUpdate = result;
            this.lastCheckTime = now;
            return result;
          }
        }
        return degradedResult(currentVersion, { status: res.status, message: `更新伺服器回應狀態代碼: ${res.status}` });
      }
      const result = parseReleaseJson(await res.json(), { repo: this.repo, currentVersion });
      this.cachedUpdate = result;
      this.lastCheckTime = now;
      return result;
    } catch (err) {
      return degradedResult(currentVersion, { error: err?.name === 'TimeoutError' ? `更新伺服器逾時（${this.timeoutMs}ms）` : String(err?.message || err) });
    }
  }

  async performUpdate({ fetchFn = globalThis.fetch } = {}) {
    if (this._busy) return { ok: false, error: '更新作業進行中', code: 'UPDATER_BUSY' };
    this._busy = true;
    try {
      const check = await this.checkUpdate({ force: true, fetchFn });
      if (!check.ok) return { ok: false, error: check.error || check.message || '無法取得版本資訊', currentVersion: check.currentVersion };
      if (!check.hasUpdate) {
        return { ok: true, alreadyLatest: true, currentVersion: check.currentVersion, latestVersion: check.latestVersion, message: '當前已是最新版本，無需更新。' };
      }
      if (this.isPackaged) {
        if (check.installerUrl) {
          const res = await downloadAndLaunchInstaller({
            check,
            fetchFn,
            downloadDir: this.downloadDir,
            downloadTimeoutMs: this.downloadTimeoutMs,
            userAgent: UA,
            onProgress: this.onProgress,
            canInstallNowFn: this.canInstallNowFn,
            launchInstallerFn: this.launchInstallerFn,
            onBeforeQuitForUpdate: this.onBeforeQuitForUpdate
          });
          if (res.ok) this.cachedUpdate = null;
          return res;
        }
        if (check.releaseUrl && this.openExternalFn) {
          await this.openExternalFn(check.releaseUrl);
          return {
            ok: true,
            method: 'installer-browser',
            openedExternal: true,
            openedUrl: check.releaseUrl,
            updated: false,
            needsRestart: false,
            currentVersion: check.currentVersion,
            latestVersion: check.latestVersion,
            message: '找不到直接安裝檔連結，已開啟瀏覽器前往版本頁手動下載升級。'
          };
        }
        return { ok: false, method: 'installer', error: '找不到新版下載網址' };
      }
      return fs.existsSync(path.join(this.projectRoot, '.git')) ? await this._updateViaGit(check) : await this._updateViaZip(check, fetchFn);
    } finally {
      this._busy = false;
    }
  }

  static shouldCopyInZip(relPath) { return shouldCopyInZip(relPath); }
  shouldCopyInZip(relPath) { return shouldCopyInZip(relPath); }

  _runGit(args) {
    return new Promise((resolve) => {
      execFile('git', args, { cwd: this.projectRoot, windowsHide: true, timeout: 120000 }, (err, stdout, stderr) => {
        resolve({ code: err ? (typeof err.code === 'number' ? err.code : -1) : 0, stdout: String(stdout || '').trim(), stderr: String(stderr || err?.message || '').trim() });
      });
    });
  }

  async _updateViaGit(check) {
    const pkgPath = path.join(this.projectRoot, 'package.json');
    let prevPkg = '';
    try { prevPkg = fs.readFileSync(pkgPath, 'utf8'); } catch {}
    const br = await this._runGit(['rev-parse', '--abbrev-ref', 'HEAD']);
    const branch = br.code === 0 && br.stdout && br.stdout !== 'HEAD' ? br.stdout : 'master';
    const fetchRes = await this._runGit(['fetch', 'origin']);
    if (fetchRes.code !== 0) return { ok: false, method: 'git', error: `Git 更新失敗 (Exit Code: ${fetchRes.code}): ${fetchRes.stderr || fetchRes.stdout}` };
    const pullRes = await this._runGit(['pull', '--ff-only', 'origin', branch]);
    if (pullRes.code !== 0) return { ok: false, method: 'git', error: `Git 更新失敗 (Exit Code: ${pullRes.code}): ${pullRes.stderr || pullRes.stdout}` };
    let nextPkg = '';
    try { nextPkg = fs.readFileSync(pkgPath, 'utf8'); } catch {}
    this.cachedUpdate = null;
    return {
      ok: true, method: 'git', updated: true, needsRestart: true,
      needsDependencyInstall: Boolean(nextPkg && nextPkg !== prevPkg),
      currentVersion: check.currentVersion, latestVersion: check.latestVersion,
      message: `Git 更新成功！已更新至最新版本 v${check.latestVersion}。${nextPkg !== prevPkg ? '（package.json 有變動，請手動執行 npm install）' : ''}`,
      details: pullRes.stdout
    };
  }

  /** 免安裝隨身版：下載 ZIP，先解壓到暫存（任一步失敗皆不動正式檔），再依白名單覆蓋。 */
  async _updateViaZip(check, fetchFn) {
    const tempDir = path.join(this.projectRoot, '.tmp_update');
    try {
      const res = await fetchFn(check.zipUrl, { headers: { 'User-Agent': UA }, signal: this._signal() });
      if (!res.ok) return { ok: false, method: 'zip', error: `下載更新包失敗: HTTP ${res.status}` };
      const buffer = Buffer.from(await res.arrayBuffer());
      fs.rmSync(tempDir, { recursive: true, force: true });
      fs.mkdirSync(tempDir, { recursive: true });
      const { written } = extractZip(buffer, tempDir, { stripTopLevel: true, filter: shouldCopyInZip });
      for (const rel of written) {
        if (!shouldCopyInZip(rel)) continue;
        const dest = path.join(this.projectRoot, rel);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(path.join(tempDir, rel), dest);
      }
      this.cachedUpdate = null;
      return {
        ok: true, method: 'zip', updated: true, needsRestart: true, filesUpdated: written.length,
        currentVersion: check.currentVersion, latestVersion: check.latestVersion,
        message: `隨身版熱覆蓋更新成功！已更新至 v${check.latestVersion}（${written.length} 個檔案）。`
      };
    } catch (err) {
      const timedOut = err?.name === 'TimeoutError';
      return { ok: false, method: 'zip', error: timedOut ? `下載更新包逾時（${this.timeoutMs}ms）` : `解壓縮或覆蓋更新發生錯誤: ${err.message}` };
    } finally {
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
    }
  }

  /** Effect Router 入口（UPDATER_OP）：{ op: 'check' | 'apply', force? } */
  async run(eff) {
    if (eff.op === 'check') return this.checkUpdate({ force: Boolean(eff.force) });
    if (eff.op === 'apply') return this.performUpdate();
    if (eff.op === 'version') return { ok: true, currentVersion: this.getCurrentVersion() };
    return { ok: false, error: `未知更新操作: ${eff.op}` };
  }
}

/** 環境變數覆寫：ONESTAGE_UPDATE_ROOT / _REPO / _ENDPOINT / _TIMEOUT_MS（測試與企業內網用）。 */
export function createUpdater(opts = {}, env = process.env) {
  return new Updater({
    ...opts,
    projectRoot: env.ONESTAGE_UPDATE_ROOT || opts.projectRoot,
    repo: env.ONESTAGE_UPDATE_REPO || opts.repo,
    endpoint: env.ONESTAGE_UPDATE_ENDPOINT || opts.endpoint || '',
    timeoutMs: Number(env.ONESTAGE_UPDATE_TIMEOUT_MS) || opts.timeoutMs || 8000
  });
}
