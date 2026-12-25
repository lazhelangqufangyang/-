import { useEffect, useRef, useState } from 'react';
import { exportJson, parseImported, STORAGE_KEY } from '../store.js';
import { apiBaseCustom, apiBaseLabel, loginBadge, readPlan, sessionToken, setApiBase } from '../api/account.js';
import { clearCloudRecords, countLines, pullRecords, pushRecords, receiptText } from '../api/records.js';
import AccountCard from '../components/AccountCard.jsx';
import MemberPage from './MemberPage.jsx';
import InstallPwa from '../components/InstallPwa.jsx';
import ConfirmDialog from '../components/ConfirmDialog.tsx';
import { Button, Card, Field, Notice } from '../components/ui.jsx';
/** 设置里的模块：一个模块一个按钮，点进去是一个子页面 */
const MODULES = [
    { key: 'profile', href: '#/settings/profile', title: '我的档案', desc: '身体数据、运动方式、想练成什么样、每周可练时间，都在四屏问答里改', ico: '☺' },
    { key: 'account', href: '#/settings/account', title: '账号', desc: '账号密码或支付宝授权登录；云端只认账号和订阅，记录要你自己点上传', ico: '◎' },
    { key: 'data', href: '#/settings/data', title: '数据与备份', desc: '导出 JSON、导入 JSON、云端整份备份和拉回、清空本机数据', ico: '≣' },
    { key: 'safety', href: '#/settings/safety', title: '安全边界', desc: '这个应用不做什么：不诊断、不冲极限、不断食', ico: '⚠' }
];
export default function SettingsPage({ state, sub, onGo, onSave, onImport, onLoggedOut }) {
    const [badge, setBadge] = useState('');
    // 只在模块列表页问一次登录状态；子页面里 AccountCard 自己会读
    useEffect(() => {
        if (sub !== '')
            return;
        let alive = true;
        void loginBadge().then((b) => {
            if (alive)
                setBadge(b);
        });
        return () => {
            alive = false;
        };
    }, [sub]);
    if (sub === 'member')
        return (<Sub title="会员与订阅" onGo={onGo}>
        <MemberPage onGo={onGo} onLoggedOut={onLoggedOut}/>
      </Sub>);
    if (sub === 'account')
        return (<Sub title="账号" onGo={onGo}>
        <AccountCard onLoggedOut={onLoggedOut}/>
      </Sub>);
    if (sub === 'data')
        return (<Sub title="数据与备份" onGo={onGo}>
        <InstallPwa />
        <BaseRow />
        <DataPanel state={state} onImport={onImport}/>
        <CloudPanel state={state} onImport={onImport}/>
      </Sub>);
    if (sub === 'safety')
        return (<Sub title="这个应用的边界" onGo={onGo}>
        <Card className="copy-stack">
          <div className="small muted">不诊断伤病：动作刺痛就停在那一组，换同肌群的动作，去看康复科或运动医学科。</div>
          <div className="small muted">不安排 1RM 和冲极限，重量建议一律偏保守。</div>
          <div className="small muted">
            不断食超过 24 小时、不提药物；补剂只按国标 GB 24154 的每日使用量区间说，不替个人算用量；热量不低于女 1600 / 男 2000 kcal，体重一周最多降 1%。
          </div>
          <div className="small muted">饮食措辞不用「罪恶」「惩罚」这类说法，不评价外观。</div>
          <div className="small muted">
            记录默认只存在这台设备的浏览器里。登录并在「数据与备份」点一次「传到云端」，上传的是那一刻的全部记录，存在你这个账号名下；不点就没有任何东西离开设备。
            云端那份随时能删，注销账号会连着一起删掉。大模型 Key 不上传。
          </div>
        </Card>
      </Sub>);
    return (<div>
      <InstallPwa />
      <div className="modlist">
        {MODULES.map((m) => (<button key={m.key} className="modbtn" onClick={() => onGo(m.href)}>
              <span className="modico">{m.ico}</span>
              <span className="modtext">
                <b>{m.title}</b>
                <span className="moddesc">{m.key === 'account' && badge ? badge : m.desc}</span>
              </span>
              <span className="modarrow">›</span>
            </button>))}
      </div>
    </div>);
}
function Sub({ title, onGo, children }) {
    return (<div>
      <Button variant="ghost" className="backbtn" onClick={() => onGo('#/settings', { replace: true })}>
        ‹ 返回设置
      </Button>
      <div className="faint small sub-label">
        {title}
      </div>
      {children}
    </div>);
}
/** 后端地址：内网穿透每起一次换一个域名，改这里一次全站跟着走 */
function BaseRow() {
    const [value, setValue] = useState(() => apiBaseCustom());
    const [msg, setMsg] = useState('');
    const apply = (raw) => {
        try {
            const saved = setApiBase(raw);
            setValue(saved);
            setMsg(saved ? `已指到 ${saved}` : '改回同源 /api：后端没跑着也能照常练，只是登录和云端备份用不了。');
        }
        catch (e) {
            setMsg(e.message);
        }
    };
    return (<Card tight>
      <h3>后端地址</h3>
      <div className="small muted">
        现在用的是 <b className="num">{apiBaseLabel()}</b>。
      </div>
      <Field label="换一个后端地址" className="stack-sm">
        <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://xxxx.trycloudflare.com/api"/>
      </Field>
      <div className="btnbar">
        <Button variant="primary" onClick={() => apply(value)}>
          保存
        </Button>
        <Button variant="ghost" onClick={() => apply('')}>
          用同源
        </Button>
      </div>
      {msg ? <Notice>{msg}</Notice> : null}
    </Card>);
}
function DataPanel({ state, onImport }) {
    const [msg, setMsg] = useState('');
    const [confirm, setConfirm] = useState(null);
    const fileRef = useRef(null);
    const download = () => {
        const blob = new Blob([exportJson(state)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `fitplan-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    };
    const readFile = (file) => {
        const fr = new FileReader();
        fr.onload = () => {
            try {
                onImport(parseImported(String(fr.result)));
                setMsg('导入完成，训练记录与档案已覆盖本机数据');
            }
            catch (e) {
                setMsg(`导入失败：${e.message}`);
            }
        };
        fr.readAsText(file);
    };
    const wipe = () => {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.clear();
        window.location.hash = '#/setup';
        window.location.reload();
    };
    return (<Card>
      <h3>导出、导入、清空</h3>
      <div className="btnbar">
        <Button onClick={download}>
          导出 JSON
        </Button>
        <Button onClick={() => fileRef.current?.click()}>
          导入 JSON
        </Button>
      </div>
      <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" onChange={(e) => {
            const f = e.target.files?.[0];
            if (f)
                readFile(f);
            e.target.value = '';
        }}/>
      <div className="btnbar stack-sm">
        <Button variant="danger" onClick={() => setConfirm({
              title: '清空本机所有数据？',
              desc: '会清掉档案、周框架、训练记录和 Key。这一步不能撤销，建议先导出 JSON。',
              onConfirm: wipe
          })}>
          清空本机数据
        </Button>
      </div>
      {msg ? <Notice>{msg}</Notice> : null}
      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.title ?? ''}
        desc={confirm?.desc}
        confirmLabel="清空"
        cancelLabel="取消"
        tone="danger"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          confirm?.onConfirm?.();
          setConfirm(null);
        }}
      />
    </Card>);
}
/** 云端那一份是整份覆盖：传之前和拉回来之前都确认一次 */
function CloudPanel({ state, onImport }) {
    const [msg, setMsg] = useState('');
    const [busy, setBusy] = useState(false);
    const [conflict, setConflict] = useState('');
    const [plan, setPlan] = useState(null);
    const [confirm, setConfirm] = useState(null);
    // 云端同步是 Pro 权益：先读一次订阅，免费版直接把按钮锁上并给升级入口
    useEffect(() => {
        if (!sessionToken())
            return;
        let alive = true;
        readPlan()
            .then((p) => { if (alive)
            setPlan(p); })
            .catch(() => { if (alive)
            setPlan(null); });
        return () => {
            alive = false;
        };
    }, []);
    if (!sessionToken())
        return (<Card className="stack-md">
        <h3>云端备份</h3>
        <div className="small muted">先在「账号」里登录，云端才知道这些记录是谁的。没登录时所有记录都只在这台设备上。</div>
      </Card>);
    const proLocked = Boolean(plan && plan.plan !== 'pro');
    const run = async (fn) => {
        setBusy(true);
        setMsg('');
        setConflict('');
        try {
            setMsg(await fn());
        }
        catch (e) {
            // 409 = 后端认出这台设备拿的是旧的一份，别把人家刚传上去的盖掉
            if (e.status === 409)
                setConflict(e.message);
            else if (e.status === 402)
                setMsg(`${e.message} 在「账号」里升级 Pro 就能继续。`);
            else
                setMsg(e.message);
        }
        finally {
            setBusy(false);
        }
    };
    const upload = () => {
        void run(async () => `已传到云端：${receiptText(await pushRecords(state))}`);
    };
    const forceUpload = () => {
        void run(async () => `已覆盖云端那一份：${receiptText(await pushRecords(state, true))}`);
    };
    const download = () => {
        void run(async () => {
            const next = await pullRecords(state);
            onImport(next);
            return `从云端拉回：${countLines(next)}`;
        });
    };
    const erase = () => {
        void run(async () => {
            await clearCloudRecords();
            return '云端那一份删了。本机的还在。';
        });
    };
    return (<Card className="stack-md">
      <h3>云端备份</h3>
      <div className="small muted">这台设备现在攒了：{countLines(state)}。传上去是按账号分开的整份记录，换设备或清了浏览器数据之后能从云端拉回来。云端同步是 Pro 权益；删云端那份不受影响。</div>
      {proLocked ? (<Notice>
          云端同步是 Pro 权益（¥{plan.price?.yuan ?? 8} / {plan.price?.days ?? 30} 天）。
          <Button variant="ghost" className="ml-2" onClick={() => { window.location.hash = '#/settings/account'; }}>去升级 Pro</Button>
        </Notice>) : null}
      <div className="btnbar stack-sm">
        <Button onClick={() => setConfirm({
              title: '覆盖云端记录？',
              desc: `云端这一份会被整份换成此刻本机的记录（${countLines(state)}）。`,
              confirmLabel: '传到云端',
              onConfirm: upload
          })} disabled={busy || proLocked}>
          传到云端
        </Button>
        <Button onClick={() => setConfirm({
              title: '用云端覆盖本机？',
              desc: '本机这份会被云端整份替换，建议先导出 JSON 留底。',
              confirmLabel: '从云端拉回',
              onConfirm: download
          })} disabled={busy || proLocked}>
          从云端拉回
        </Button>
        <Button variant="ghost" onClick={() => setConfirm({
              title: '删除云端记录？',
              desc: '只删云端那一份，本机记录不动。',
              confirmLabel: '删云端',
              onConfirm: erase
          })} disabled={busy}>
          删云端那一份
        </Button>
      </div>
      {conflict ? (<div className="conflict">
          <div className="missing">{conflict}</div>
          <div className="btnbar">
            <Button onClick={forceUpload} disabled={busy}>
              就用本机这份覆盖
            </Button>
            <Button variant="ghost" onClick={() => setConfirm({
                  title: '用云端覆盖本机？',
                  desc: '本机这份会被云端整份替换，建议先导出 JSON 留底。',
                  confirmLabel: '从云端拉回',
                  onConfirm: download
              })} disabled={busy}>
              先把云端那份拉回来
            </Button>
          </div>
        </div>) : null}
      {msg ? <Notice>{msg}</Notice> : null}
      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.title ?? ''}
        desc={confirm?.desc}
        confirmLabel={confirm?.confirmLabel ?? '确认'}
        cancelLabel="取消"
        tone="warning"
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          confirm?.onConfirm?.();
          setConfirm(null);
        }}
      />
    </Card>);
}
