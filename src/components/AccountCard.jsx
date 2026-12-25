import { useCallback, useEffect, useState } from 'react';
import PasswordInput from './PasswordInput.jsx';
import { InlineStatus } from './Feedback.jsx';
import ConfirmDialog from './ConfirmDialog.tsx';
import { checkHealth, closeAccount, createProOrder, logOut, orderStatus, readPlan, readSession, refreshOrder, sessionToken, signInHref, signInWithPassword } from '../api/account.js';
import { setActiveAccountKey } from '../store.js';
/** 跳去收银台之前记下这一单，回来时用它查一次到账 */
const ORDER_KEY = 'fitplan.order';
function when(v) {
    if (!v)
        return '—';
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? v : d.toLocaleString('zh-CN', { hour12: false });
}
function day(v) {
    if (!v)
        return '—';
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString('zh-CN');
}
export default function AccountCard({ onLoggedIn, onLoggedOut, variant = 'card' }) {
    const [health, setHealth] = useState(null);
    const [acct, setAcct] = useState(null);
    const [plan, setPlan] = useState(null);
    const [msg, setMsg] = useState('');
    const [msgTone, setMsgTone] = useState('info');
    const [confirmClose, setConfirmClose] = useState(false);
    const [busy, setBusy] = useState(false);
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');
    const [authMsg, setAuthMsg] = useState('');
    /** 注册和登录回的是同一个形状，差别只在后端那一条 INSERT 还是那条 SELECT */
    const signIn = async (path) => {
        setBusy(true);
        setAuthMsg('');
        try {
            const res = await signInWithPassword(path, name.trim(), password);
            setPassword('');
            // 初始口令登录后先改密：App 会按这个地址渲染强制改密页
            if (res?.mustChangePassword) {
                window.location.hash = '#/change-password';
                return;
            }
            const nextKey = String(res?.accountKey || res?.user?.accountKey || res?.user?.id || name.trim().toLowerCase() || '');
            if (nextKey) {
                setActiveAccountKey(nextKey);
            }
            await refresh();
            onLoggedIn?.(nextKey);
        }
        catch (e) {
            setAuthMsg(e.message);
        }
        finally {
            setBusy(false);
        }
    };
    const refresh = useCallback(async () => {
        setMsg('');
        let hc = null;
        try {
            hc = await checkHealth();
        }
        catch {
            setHealth(null);
            setAcct(null);
            setPlan(null);
            setMsg('连不上登录服务。本机记录不受影响，可继续练和记。');
            setMsgTone('danger');
            return;
        }
        setHealth(hc);
        if (hc.db !== 'up') {
            setAcct(null);
            setPlan(null);
            setMsg('登录服务在，但数据库没通，暂时登不上。');
            setMsgTone('warning');
            return;
        }
        if (!sessionToken()) {
            setAcct(null);
            setPlan(null);
            return;
        }
        try {
            setAcct(await readSession());
            setPlan(await readPlan());
        }
        catch {
            // 会话过期或本机清过：令牌留着没意义，直接当没登录
            setAcct(null);
            setPlan(null);
        }
    }, []);
    useEffect(() => {
        void refresh();
    }, [refresh]);
    // 从收银台回来：先读本地状态，再主动查单兜底；成功、关闭、退款、未确认各有各的文案
    useEffect(() => {
        const no = localStorage.getItem(ORDER_KEY);
        if (!no)
            return;
        let cancelled = false;
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        void (async () => {
            let state = await orderStatus(no).catch((e) => {
                if (e && (e.status === 403 || e.status === 404))
                    localStorage.removeItem(ORDER_KEY);
                return null;
            });
            if (cancelled || !state)
                return;
            for (let i = 0; i < 3 && state.status !== 'paid' && state.status !== 'closed' && !cancelled; i += 1) {
                await sleep(2000);
                state = await refreshOrder(no).catch(() => state);
                if (cancelled)
                    return;
            }
            if (state.refundStatus === 'refunded') {
                localStorage.removeItem(ORDER_KEY);
                await refresh();
                setMsg('这一单已退款到支付宝，Pro 权益已收回。');
                setMsgTone('info');
            }
            else if (state.status === 'paid') {
                localStorage.removeItem(ORDER_KEY);
                await refresh();
                setMsg('这一单到账了。');
                setMsgTone('success');
            }
            else if (state.status === 'closed') {
                localStorage.removeItem(ORDER_KEY);
                setMsg('交易已关闭，没有扣款。');
                setMsgTone('info');
            }
            else {
                setMsg('支付结果还没回来，稍后自动到账，也可以重新读一遍。');
                setMsgTone('warning');
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [refresh]);
    const buy = async () => {
        setBusy(true);
        setMsg('');
        try {
            const o = await createProOrder();
            localStorage.setItem(ORDER_KEY, o.outTradeNo);
            window.location.href = o.url;
        }
        catch (e) {
            setMsg(e.message);
            setMsgTone('danger');
            setBusy(false);
        }
    };
    const out = async () => {
        setBusy(true);
        let failed = '';
        try {
            await logOut();
        }
        catch (e) {
            failed = `退出没成：${e.message}`;
        }
        setActiveAccountKey('');
        setAcct(null);
        setPlan(null);
        setBusy(false);
        setMsg(failed || '已退出登录。');
        setMsgTone(failed ? 'danger' : 'success');
        // 设置页退出后要回到登录页；登录页自己退不用额外跳
        onLoggedOut?.();
    };
    const close = () => {
        setBusy(true);
        closeAccount()
            .then(() => {
            setAcct(null);
            setPlan(null);
            setMsg('云端账号已注销。');
            setMsgTone('success');
        })
            .catch((e) => {
            setMsg(`注销没成：${e.message}`);
            setMsgTone('danger');
        })
            .finally(() => setBusy(false));
    };
    const confirmDialog = (<ConfirmDialog
        open={confirmClose}
        title="注销云端账号？"
        desc="会删除云端这一行（账号、订阅状态、会话）。本机记录不受影响，要留底请先导出 JSON。"
        confirmLabel="注销"
        cancelLabel="取消"
        tone="danger"
        busy={busy}
        onCancel={() => setConfirmClose(false)}
        onConfirm={() => {
            setConfirmClose(false);
            close();
        }}
    />);
    const alipayReady = health?.alipay === 'configured';
    // 登录页专用排版：表单逻辑与设置页共用，只是换一套结构和样式
    if (variant === 'login') {
        return (<div className="login-form">
          {acct ? (<>
              <div className="login-signed">
                <span className="login-signed-dot"/>
                <div>
                  <b>{acct.kind === 'password' ? acct.handle : `支付宝尾号 ${acct.handle}`}</b>
                  <small>已登录 · {acct.plan === 'pro' ? 'Pro' : '免费版'}</small>
                </div>
              </div>
              {plan ? (<div className="login-plan">
                  <div>
                    <b>{plan.plan === 'pro' ? 'Pro 会员' : '免费版'}</b>
                    <small>{plan.plan === 'pro' ? `到 ${day(plan.expiresAt)}` : `¥${plan.price.yuan} / ${plan.price.days} 天`}</small>
                  </div>
                  {plan.payReady ? (<button className="login-plan-btn" onClick={() => void buy()} disabled={busy}>
                      {plan.plan === 'pro' ? `续 ${plan.price.days} 天` : '升级 Pro'}
                    </button>) : (<span className="login-muted">收款还没开通</span>)}
                </div>) : null}
              <div className="login-alt-row">
                <button type="button" className="login-link" onClick={() => void out()} disabled={busy}>
                  退出这台设备
                </button>
                <button type="button" className="login-link danger" onClick={() => setConfirmClose(true)} disabled={busy}>
                  注销云端账号
                </button>
              </div>
              <button type="button" className="login-link subtle" onClick={() => void refresh()} disabled={busy}>
                重新读一遍
              </button>
            </>) : (<>
              <form className="login-fields" onSubmit={(e) => {
                    e.preventDefault();
                    void signIn('/auth/login');
                }}>
                <div className="login-field">
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="用户名" aria-label="用户名" autoComplete="username"/>
                </div>
                <div className="login-field">
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="4.5" y="10" width="15" height="10" rx="2"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10"/></svg>
                  <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder="密码" ariaLabel="密码" autoComplete="current-password"/>
                </div>
                <button className="login-submit" type="submit" disabled={busy || !name.trim() || !password}>
                  {busy ? '登录中…' : '登录'}
                </button>
              </form>
              <div className="login-alt-row">
                <button type="button" className="login-link" onClick={() => void signIn('/auth/register')} disabled={busy}>
                  注册一个新账号
                </button>
                {alipayReady ? (<a className="login-link" href={signInHref()}>
                    用支付宝登录
                  </a>) : (<span className="login-muted">支付宝未开通</span>)}
              </div>
            </>)}
          {authMsg ? <InlineStatus tone="danger">{authMsg}</InlineStatus> : null}
          {msg ? <InlineStatus tone={msgTone}>{msg}</InlineStatus> : null}
          <div className="login-note">登录后才能使用训练记录与云端备份</div>
          {confirmDialog}
        </div>);
    }
    return (<div className="card">
      {acct ? (<div className="acct-line">
          <span className="acct-on">已登录</span>
          <span>{acct.kind === 'password' ? `账号 ${acct.handle}` : `支付宝 uid 尾号 ${acct.handle}`}</span>
          <span>{acct.plan === 'pro' ? 'Pro' : '免费版'}</span>
          <span>注册 {when(acct.createdAt)}</span>
          <span>最近登录 {when(acct.lastLoginAt)}</span>
        </div>) : null}

      {acct && plan ? (<div className="pro-box">
          <div>
            <div className="pro-name">{plan.plan === 'pro' ? 'Pro' : '免费版'}</div>
            <div className="faint small">
              {plan.plan === 'pro' ? `到 ${day(plan.expiresAt)}` : `¥${plan.price.yuan} 用 ${plan.price.days} 天`}
            </div>
          </div>
          {plan.payReady ? (<button className="btn primary" onClick={() => void buy()} disabled={busy}>
              {plan.plan === 'pro' ? `续 ${plan.price.days} 天` : '升级 Pro'}
            </button>) : (<span className="faint small">收款还没开通</span>)}
        </div>) : null}

      <div className="btnbar stack-md">
        {acct ? (<>
            <button className="btn ghost" onClick={() => void out()} disabled={busy}>
              退出这台设备
            </button>
            <button className="btn danger" onClick={() => setConfirmClose(true)} disabled={busy}>
              注销云端那一行
            </button>
          </>) : (<a className={`btn primary${alipayReady ? '' : ' off'}`} href={alipayReady ? signInHref() : undefined} aria-disabled={!alipayReady}>
            用支付宝登录
          </a>)}
        <button className="btn ghost" onClick={() => void refresh()} disabled={busy}>
          重新读一遍
        </button>
      </div>

      {!acct ? (<div className="pw-box">
          <div className="faint small">
            没配支付宝应用也能用：起一个账号密码，换设备登录同一个账号就能把云端那份拉回来。
          </div>
          <div className="field">
            <label>账号名</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="3–32 个字符，例：lin_01"/>
          </div>
          <div className="field">
            <label>密码</label>
            <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder="至少 8 位，不能全是数字" ariaLabel="密码"/>
          </div>
          <div className="btnbar">
            <button className="btn primary" onClick={() => void signIn('/auth/login')} disabled={busy || !name.trim() || !password}>
              登录
            </button>
            <button className="btn ghost" onClick={() => void signIn('/auth/register')} disabled={busy || !name.trim() || !password}>
              注册一个新账号
            </button>
          </div>
          {authMsg ? <InlineStatus tone="danger">{authMsg}</InlineStatus> : null}
          <div className="faint small">
            库里存的是密码的散列，明文不落库，忘了找不回来；本机 JSON 导出是保底。
          </div>
        </div>) : null}

      {msg ? <InlineStatus tone={msgTone}>{msg}</InlineStatus> : null}
      {confirmDialog}
    </div>);
}
