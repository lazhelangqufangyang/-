/**
 * 看门狗：src / public / index.html 一有改动就重新打包并增量部署。
 * 和 deploy.mjs 共用同一份凭据（server/.deploy.json 或环境变量）。
 *
 * 用法：npm run deploy:watch
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WATCH = ['src', 'public', 'index.html', 'vite.config.js'];
const DEBOUNCE = 2500;

let timer = null;
let running = false;
let pending = false;

function deploy() {
  if (running) {
    pending = true;
    return;
  }
  running = true;
  const t = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  console.log(`[${t}] 检测到改动，开始部署 ...`);
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'deploy.mjs')], { cwd: ROOT, stdio: 'inherit' });
  child.on('exit', (code) => {
    running = false;
    if (code !== 0) console.log('这次没传成，看上面的报错');
    if (pending) {
      pending = false;
      schedule();
    }
  });
}

function schedule() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(deploy, DEBOUNCE);
}

console.log('盯着这些路径：' + WATCH.join(' · '));
console.log('改完保存后约 3 秒自动打包上传；Ctrl+C 停止。');

for (const target of WATCH) {
  const full = path.join(ROOT, target);
  if (!fs.existsSync(full)) continue;
  fs.watch(full, { recursive: fs.statSync(full).isDirectory() }, () => schedule());
}
