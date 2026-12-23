import { useState } from 'react';
import PasswordInput from '../components/PasswordInput.jsx';
import { InlineStatus } from '../components/Feedback.jsx';
import { signInWithPassword } from '../api/account.js';

/**
 * 注册页：和登录页是两个独立界面，不走同一个表单。
 * 登录页左侧是斯巴达视觉 + 右侧表单；这里只有一张窄卡，顶部一条深色横幅区分身份。
 */
export default function RegisterPage({ onRegistered }) {
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const submit = async (e) => {
        e.preventDefault();
        if (busy)
            return;
        setBusy(true);
        setError('');
        try {
            const res = await signInWithPassword('/auth/register', name.trim(), password);
            setPassword('');
            if (res?.mustChangePassword) {
                window.location.hash = '#/change-password';
                return;
            }
            onRegistered?.(res);
        }
        catch (err) {
            setError(err.message);
        }
        finally {
            setBusy(false);
        }
    };

    return (<div className="login-page">
      <div className="login-box login-box-single reg-box">
        <div className="reg-hero">
          <span className="reg-mark" aria-hidden="true">练</span>
          <div>
            <b>创建账号</b>
            <small>用来把本机记录带到别的设备</small>
          </div>
        </div>

        <main className="login-panel">
          <div className="login-card">
            <form className="login-fields" onSubmit={submit}>
              <div className="login-field">
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="用户名" aria-label="用户名" autoComplete="username" autoFocus/>
              </div>
              <div className="login-field">
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="4.5" y="10" width="15" height="10" rx="2"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10"/></svg>
                <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder="设置密码" ariaLabel="密码" autoComplete="new-password"/>
              </div>
              <button className="login-submit" type="submit" disabled={busy || !name.trim() || !password}>
                {busy ? '创建中…' : '注册'}
              </button>
            </form>

            {error ? <InlineStatus tone="danger">{error}</InlineStatus> : null}

            <div className="login-alt-row">
              <a className="login-link" href="#/login">已有账号，去登录</a>
            </div>
          </div>
        </main>
      </div>
    </div>);
}
