/**
 * 一键部署：打包 → 只传变了的文件到服务器 → 删除服务器上已经不存在的旧文件。
 *
 * 凭据按优先级读：环境变量 DEPLOY_HOST/PORT/USER/PASS，
 * 否则读 server/.deploy.json（这个文件不进版本库），格式：
 *   { "host": "47.94.53.86", "port": 22, "user": "root", "pass": "***", "dir": "/opt/fitplan/dist" }
 *
 * 用法：npm run deploy
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'ssh2';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const MANIFEST = '.deploy-manifest.json';

function loadConfig() {
  if (process.env.DEPLOY_HOST && process.env.DEPLOY_PASS) {
    return {
      host: process.env.DEPLOY_HOST,
      port: Number(process.env.DEPLOY_PORT || 22),
      user: process.env.DEPLOY_USER || 'root',
      pass: process.env.DEPLOY_PASS,
      dir: process.env.DEPLOY_DIR || '/opt/fitplan/dist',
    };
  }
  const file = path.join(ROOT, 'server', '.deploy.json');
  if (!fs.existsSync(file)) {
    console.error('缺少 server/.deploy.json，或者设置 DEPLOY_HOST / DEPLOY_PASS 环境变量');
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function walk(dir, base = '') {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = base ? `${base}/${name}` : name;
    if (fs.statSync(full).isDirectory()) out.push(...walk(full, rel));
    else out.push({ full, rel });
  }
  return out;
}

const sha = (buf) => createHash('sha1').update(buf).digest('hex').slice(0, 16);

function build() {
  console.log('打包中 ...');
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const r = spawnSync(npm, ['run', 'build'], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) {
    console.error('打包失败，放弃部署');
    process.exit(r.status ?? 1);
  }
}

const run = (conn, cmd) =>
  new Promise((resolve) => {
    conn.exec(cmd, (err, stream) => {
      if (err) return resolve({ code: 1, out: String(err.message) });
      let out = '';
      stream.on('data', (d) => (out += d));
      stream.stderr.on('data', (d) => (out += d));
      stream.on('close', (code) => resolve({ code, out }));
    });
  });

const connect = (cfg) =>
  new Promise((resolve, reject) => {
    const conn = new Client();
    conn
      .on('ready', () => resolve(conn))
      .on('error', reject)
      .connect({ host: cfg.host, port: cfg.port, username: cfg.user, password: cfg.pass, readyTimeout: 20000 });
  });

async function main() {
  const cfg = loadConfig();
  // 已经手动打过包时跳过重复构建；默认仍然打包，避免忘了更新 dist。
  if (process.env.DEPLOY_SKIP_BUILD !== '1') build();

  const files = walk(DIST);
  const local = new Map();
  for (const f of files) local.set(f.rel, sha(fs.readFileSync(f.full)));

  const conn = await connect(cfg);
  const sftp = await new Promise((res, rej) => conn.sftp((e, s) => (e ? rej(e) : res(s))));
  const readRemote = () =>
    new Promise((resolve) => {
      let buf = '';
      sftp
        .createReadStream(`${cfg.dir}/${MANIFEST}`)
        .on('data', (d) => (buf += d))
        .on('error', () => resolve({}))
        .on('end', () => {
          try {
            resolve(JSON.parse(buf || '{}'));
          } catch {
            resolve({});
          }
        });
    });
  const put = (l, r) => new Promise((res, rej) => sftp.fastPut(l, r, (e) => (e ? rej(e) : res())));
  const mkdirp = (remote) =>
    new Promise((resolve) => {
      const parts = remote.split('/').filter(Boolean);
      let cur = '';
      const step = () => {
        if (!parts.length) return resolve();
        cur += `/${parts.shift()}`;
        sftp.mkdir(cur, () => step());
      };
      step();
    });

  const remote = await readRemote();
  const changed = [];
  for (const f of files) {
    if (remote[f.rel] !== local.get(f.rel)) changed.push(f);
  }
  const removed = Object.keys(remote).filter((rel) => !local.has(rel));

  for (const f of changed) {
    const dir = path.posix.dirname(f.rel);
    if (dir !== '.') await mkdirp(`${cfg.dir}/${dir}`);
    await put(f.full, `${cfg.dir}/${f.rel}`);
  }

  if (removed.length) {
    const list = removed.map((r) => `${cfg.dir}/${r}`).join(' ');
    await run(conn, `rm -f ${list}`);
  }

  // 末了写一份清单，下次只传变化的文件
  const tmpManifest = path.join(ROOT, '.deploy-manifest.tmp');
  fs.writeFileSync(tmpManifest, JSON.stringify(Object.fromEntries(local), null, 2));
  await put(tmpManifest, `${cfg.dir}/${MANIFEST}`);
  fs.unlinkSync(tmpManifest);

  conn.end();
  console.log(`已部署：上传 ${changed.length} 个，删除 ${removed.length} 个，未变 ${files.length - changed.length} 个`);
}

main().catch((err) => {
  console.error('部署失败：', err && err.message ? err.message : err);
  process.exit(1);
});
