import { useState } from 'react';
import PasswordInput from '../components/PasswordInput.jsx';
import { changePassword, logOut } from '../api/account.js';

/**
 * 首次登录强制改密：整屏独立，不进底部导航。
 * 初始口令只用来把账号登进来，改密成功后才放行其余接口。
 */
export default function ChangePasswordPage({ onDone, onLogout }) {
    const [current, setCurrent] = useState('');
    const [next, setNext] = useState('');
    const [confirm, setConfirm] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const submit = async (e) => {
        e.preventDefault();
        if (busy)
            return;
        setError('');
        if (next.length < 8 || next.length > 64) {
            setError('新密码要 8–64 个字符。');
            return;
        }
        if (/^\d+$/.test(next)) {
            setError('新密码不能全是数字。');
            return;
        }
        if (next !== confirm) {
            setError('两次输入的新密码不一样。');
            return;
        }
        if (next === current) {
            setError('新密码要和当前密码不一样。');
            return;
        }
        setBusy(true);
        try {
            await changePassword(current, next);
            setCurrent('');
            setNext('');
            setConfirm('');
            onDone?.();
        }
        catch (err) {
            setError(err.message);
        }
        finally {
            setBusy(false);
        }
    };

    const leave = async () => {
        setBusy(true);
        try {
            await logOut();
        }
        catch {
            // 后端没删掉会话也不影响：logOut 已经清了本机令牌
        }
        finally {
            setBusy(false);
            onLogout?.();
        }
    };

    return (<div className="login-page">
      <div className="login-box login-box-single">
        <main className="login-panel">
          <div className="login-card">
            <header className="login-head">
              <h2>先改一下密码</h2>
              <p>初始密码只能用来登录一次，改完才能继续使用账号。</p>
            </header>

            <form className="login-fields" onSubmit={submit}>
              <div className="login-field">
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="4.5" y="10" width="15" height="10" rx="2"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10"/></svg>
                <PasswordInput value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="当前密码" ariaLabel="当前密码" autoComplete="current-password"/>
              </div>
              <div className="login-field">
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="4.5" y="10" width="15" height="10" rx="2"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10"/></svg>
                <PasswordInput value={next} onChange={(e) => setNext(e.target.value)} placeholder="新密码（8–64 位，不能全是数字）" ariaLabel="新密码" autoComplete="new-password"/>
              </div>
              <div className="login-field">
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="4.5" y="10" width="15" height="10" rx="2"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10"/></svg>
                <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="再输一次新密码" ariaLabel="确认新密码" autoComplete="new-password"/>
              </div>
              <button className="login-submit" type="submit" disabled={busy || !current || !next || !confirm}>
                {busy ? '保存中…' : '保存新密码'}
              </button>
            </form>

            {error ? <div className="login-error">{error}</div> : null}

            <div className="login-alt-row">
              <button type="button" className="login-link" onClick={() => void leave()} disabled={busy}>
                退出登录
              </button>
            </div>
            <div className="login-note">新密码 8–64 位，不能全是数字；改完就用新密码登录。</div>
          </div>
        </main>
      </div>
    </div>);
}
