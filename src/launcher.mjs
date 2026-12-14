/**
 * OneStage (壹舞台) — 純 Node 乾淨啟動器 (0 .bat / 0 .ps1)
 * 自動清除 VS Code / Antigravity 終端機繼承之 ELECTRON_RUN_AS_NODE=1 環境污染，確保 Electron GUI 正常啟動。
 */

import { spawn } from 'node:child_process';
import electronPath from 'electron';

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(String(electronPath), ['.', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
