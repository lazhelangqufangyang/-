/**
 * 只上传后端 jar / schema，不覆盖服务器上的 .env。
 * 如果服务器 .env 里还没有 FITPLAN_VISION_*，把本机 server/.env 的这几行补进去（只追加，不覆盖）。
 *
 * 用法：node scripts/deploy-backend.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'ssh2';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', '.deploy.json'), 'utf8'));
const JAR = path.join(ROOT, 'backend', 'target', 'fitplan-api.jar');
const SCHEMA = path.join(ROOT, 'server', 'schema.sql');
const LOCAL_ENV = path.join(ROOT, 'server', '.env');
const REMOTE_ENV = '/opt/fitplan/server/.env';

if (!fs.existsSync(JAR))
    throw new Error('jar 不存在，先构建后端');

const localText = fs.readFileSync(LOCAL_ENV, 'utf8');
const visionLines = localText
    .split(/\r?\n/)
    .filter((line) => /^FITPLAN_VISION_/.test(line.trim()) && line.includes('='));

function connect() {
    return new Promise((resolve, reject) => {
        const conn = new Client();
        conn
            .on('ready', () => resolve(conn))
            .on('error', reject)
            .connect({ host: cfg.host, port: cfg.port || 22, username: cfg.user, password: cfg.pass, readyTimeout: 20000 });
    });
}
function exec(conn, command) {
    return new Promise((resolve) => {
        conn.exec(command, (err, stream) => {
            if (err)
                return resolve({ code: 1, out: String(err.message) });
            let out = '';
            stream.on('data', (d) => (out += d));
            stream.stderr.on('data', (d) => (out += d));
            stream.on('close', (code) => resolve({ code, out }));
        });
    });
}
function readRemote(sftp, filename) {
    return new Promise((resolve, reject) => {
        let data = '';
        sftp.createReadStream(filename)
            .on('data', (chunk) => (data += chunk))
            .on('error', reject)
            .on('end', () => resolve(data));
    });
}
function put(sftp, local, remote) {
    return new Promise((resolve, reject) => sftp.fastPut(local, remote, (err) => (err ? reject(err) : resolve())));
}
function writeRemote(sftp, remote, content) {
    return new Promise((resolve, reject) => {
        const stream = sftp.createWriteStream(remote, { mode: 0o600 });
        stream.on('error', reject);
        stream.on('close', resolve);
        stream.end(content);
    });
}

async function main() {
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const conn = await connect();
    try {
        const sftp = await new Promise((res, rej) => conn.sftp((e, s) => (e ? rej(e) : res(s))));

        console.log('备份旧 jar ...');
        let r = await exec(conn, `cp -a /opt/fitplan/fitplan-api.jar /opt/fitplan/fitplan-api.jar.bak-${stamp} && echo backed-up`);
        console.log(r.out.trim());

        console.log('上传 jar ...');
        await put(sftp, JAR, '/opt/fitplan/fitplan-api.jar');
        console.log('上传 schema ...');
        await put(sftp, SCHEMA, REMOTE_ENV.replace(/\.env$/, 'schema.sql'));

        if (visionLines.length) {
            let remoteEnv = '';
            try {
                remoteEnv = await readRemote(sftp, REMOTE_ENV);
            }
            catch {
                throw new Error('读不到服务器 .env，停止，避免覆盖生产配置');
            }
            if (!/^FITPLAN_VISION_API_KEY=.+/m.test(remoteEnv)) {
                const next = remoteEnv.replace(/\s*$/, '') + '\n\n# 拍照估热量（由部署脚本追加）\n' + visionLines.join('\n') + '\n';
                await writeRemote(sftp, `${REMOTE_ENV}.tmp`, next);
                await exec(conn, `mv ${REMOTE_ENV}.tmp ${REMOTE_ENV} && chmod 600 ${REMOTE_ENV} && chown fitplan:fitplan ${REMOTE_ENV}`);
                console.log(`已追加 ${visionLines.length} 行视觉配置到服务器 .env`);
            }
            else {
                console.log('服务器 .env 已有视觉配置，保留原值');
            }
        }

        console.log('重启服务 ...');
        r = await exec(conn, [
            'chown fitplan:fitplan /opt/fitplan/fitplan-api.jar /opt/fitplan/server/schema.sql',
            'systemctl restart fitplan-api',
            'for i in $(seq 1 30); do',
            '  out=$(curl -sf -m 5 http://127.0.0.1:8787/api/health) && echo "$out" && exit 0',
            '  sleep 1',
            'done',
            'systemctl status fitplan-api --no-pager -l | tail -20',
            'exit 1'
        ].join('\n'));
        console.log(r.out.trim());
        if (r.code !== 0)
            throw new Error('服务重启或健康检查失败');
        console.log(`后端已部署，备份：/opt/fitplan/fitplan-api.jar.bak-${stamp}`);
    }
    finally {
        conn.end();
    }
}

main().catch((error) => {
    console.error('部署失败：', error.message);
    process.exit(1);
});
