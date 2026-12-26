/**
 * OneStage (壹舞台) — 自動更新純邏輯（0-DOM、0-IO；T-07）
 * 對照舊專案 ppt-stage-deck/src/core/updater.mjs：compareSemver(L17–L30)、shouldCopyInZip(L191–L211)、
 * Release JSON 解析(L129–L145)與 package.json 降級解析(L89–L115) 抽離為可離線測試的純函式。
 * 🛡️ 關鍵護欄：更新覆蓋時絕對保護使用者 data/、.env、logs/ 等不被洗掉。
 */

export const DEFAULT_UPDATE_REPO = 'ytrt6545ytrt6545/onestage';

/** 更新覆蓋時絕對不碰的路徑前綴（使用者資料、環境、日誌、模型、相依套件、版控）。 */
export const PROTECTED_PREFIXES = Object.freeze([
  'data/',
  'logs/',
  'models/',
  'assets/',
  'runtime/',
  'dist/',
  'node_modules/',
  'scratch/',
  'artifacts/',
  '.tmp_',
  '.git/'
]);

/** 更新覆蓋時絕對不碰的單一檔案（相對根目錄，小寫比對）。 */
export const PROTECTED_FILES = Object.freeze(['.env', '.env.local']);

/**
 * 比較兩語意化版本號。
 * @returns {number} 1 若 a > b；-1 若 a < b；0 若相等
 */
export function compareSemver(a, b) {
  const clean = (v) => String(v || '').trim().replace(/^v/i, '');
  const pa = clean(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = clean(b).split('.').map((n) => parseInt(n, 10) || 0);
  const maxLen = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < maxLen; i++) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

/** 規範化壓縮檔內路徑：統一斜線、去前導斜線；含 `..` 或磁碟機代號則回傳 null（zip-slip 防護）。 */
export function normalizeEntryPath(relPath) {
  const norm = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!norm) return null;
  if (/^[a-zA-Z]:/.test(norm)) return null;
  if (norm.split('/').some((seg) => seg === '..')) return null;
  return norm;
}

/**
 * 判斷 ZIP 熱覆蓋時是否應複製該檔案（相對專案根目錄）。
 * 保護：data/、logs/、models/、node_modules/、.git/、.env 等；不安全路徑一律拒絕。
 */
export function shouldCopyInZip(relPath) {
  const norm = normalizeEntryPath(relPath);
  if (!norm) return false;
  const lower = norm.toLowerCase();
  for (const prefix of PROTECTED_PREFIXES) {
    const bare = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
    if (lower === bare || lower.startsWith(prefix)) return false;
  }
  if (PROTECTED_FILES.includes(lower)) return false;
  return true;
}

/** 解析 GitHub Release API JSON 為標準更新資訊（含 NSIS Setup.exe 資產偵測）。 */
export function parseReleaseJson(data, { repo, currentVersion }) {
  const latestTag = data?.tag_name || `v${currentVersion}`;
  const latestVersion = String(latestTag).replace(/^v/i, '');
  const assets = Array.isArray(data?.assets) ? data.assets : [];
  const setupAsset =
    assets.find((a) => /Setup.*\.exe$/i.test(String(a?.name || '')) && a?.browser_download_url) ||
    assets.find((a) => /\.exe$/i.test(String(a?.name || '')) && a?.browser_download_url) ||
    null;
  return {
    ok: true,
    source: 'release',
    currentVersion,
    latestVersion,
    latestTag,
    hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
    releaseNotes: data?.body || '',
    releaseName: data?.name || latestTag,
    publishedAt: data?.published_at || '',
    releaseUrl: data?.html_url || `https://github.com/${repo}/releases/latest`,
    installerUrl: setupAsset ? String(setupAsset.browser_download_url) : '',
    installerName: setupAsset ? String(setupAsset.name || '') : '',
    zipUrl: data?.zipball_url || `https://github.com/${repo}/archive/refs/tags/${latestTag}.zip`
  };
}

/** 無正式 Release（404）時，以主分支 package.json 降級解析。 */
export function parsePackageJsonFallback(pkg, { repo, currentVersion, zipUrl }) {
  const latestVersion = String(pkg?.version || currentVersion).replace(/^v/i, '');
  return {
    ok: true,
    source: 'package.json',
    currentVersion,
    latestVersion,
    latestTag: `v${latestVersion}`,
    hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
    releaseNotes: pkg?.description ? `${pkg.description}\n（來源：GitHub master 最新版）` : '來自 GitHub master 分支的最新版本。',
    releaseName: `v${latestVersion}`,
    publishedAt: '',
    releaseUrl: `https://github.com/${repo}`,
    zipUrl: zipUrl || `https://github.com/${repo}/archive/refs/heads/master.zip`
  };
}

/** 失敗結果統一形狀（靜默降級：不拋例外）。 */
export function degradedResult(currentVersion, extra = {}) {
  return { ok: false, currentVersion, latestVersion: currentVersion, hasUpdate: false, ...extra };
}

/** 淨化下載安裝檔名：僅保留安全字元並確保以 .exe 結尾。 */
export function sanitizeInstallerFilename(name, fallbackVersion = '') {
  const safeVer = String(fallbackVersion || 'latest').replace(/[^a-zA-Z0-9._-]/g, '') || 'latest';
  const fallback = `OneStage-Setup-${safeVer}.exe`;
  const base = String(name || '').split(/[\\/]/).pop() || '';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!cleaned || !/\.exe$/i.test(cleaned)) return fallback;
  return cleaned;
}

/** state.updater 初始值。 */
export function emptyUpdaterState() {
  return {
    status: 'idle', // idle | checking | updating | done | error
    currentVersion: '',
    latestVersion: '',
    hasUpdate: false,
    method: '',
    needsRestart: false,
    message: '',
    error: '',
    releaseNotes: '',
    releaseUrl: '',
    installerUrl: '',
    installerName: '',
    downloadPercent: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    installerPath: '',
    launchingInstaller: false,
    lastCheckedAt: 0
  };
}
