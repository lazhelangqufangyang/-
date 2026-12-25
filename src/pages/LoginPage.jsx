import { useState } from 'react';
import AccountCard from '../components/AccountCard.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import useAdminLogin from '../hooks/useAdminLogin.js';

/**
 * 登录页：桌面是左右分栏（盔甲人物视觉 + 表单），手机上下堆叠。
 * 开发环境在同一张卡里提供「用户 / 管理员」两个登录标签，方便测试。
 * 训练记录必须登录后使用，所以这里不再提供「先不登录」的入口。
 */
export default function LoginPage({ onLoggedIn, onGuest }) {
    const [mode, setMode] = useState('user');
    const admin = useAdminLogin(() => {
        window.location.hash = '#/admin';
    });
    const isAdmin = import.meta.env.DEV && mode === 'admin';
    return (<div className="login-page">
      <div className="login-box">
        <aside className="login-visual">
          <div className="login-visual-copy">
            <div className="login-logo">破</div>
            <h1>破晓 · 科学训练</h1>
            <p>破晓 · 把「想练成什么样」翻成今天就能做的清单。</p>
            <div className="login-chips">
              <span>周框架</span>
              <span>逐组记录</span>
              <span>饮食追踪</span>
            </div>
          </div>
        </aside>

        <main className="login-panel">
          <div className="login-card">
            <header className="login-head">
              <h2>{isAdmin ? '管理员登录' : '欢迎回来'}</h2>
              <p>{isAdmin ? '独立账号；查单、退款、补发都会写审计。' : '登录账号继续使用订阅与云端备份'}</p>
            </header>

            {import.meta.env.DEV ? (<div className="login-switch" role="tablist" aria-label="登录身份">
                <button type="button" role="tab" aria-selected={!isAdmin} className={isAdmin ? '' : 'on'} onClick={() => setMode('user')}>
                  用户登录
                </button>
                <button type="button" role="tab" aria-selected={isAdmin} className={isAdmin ? 'on' : ''} onClick={() => setMode('admin')}>
                  管理员登录
                </button>
              </div>) : null}

            {isAdmin ? (<>
                <form className="login-fields" onSubmit={admin.submit}>
                  <div className="login-field">
                    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>
                    <input value={admin.loginName} onChange={(e) => admin.setLoginName(e.target.value)} placeholder="管理员账号" aria-label="管理员账号" autoComplete="username"/>
                  </div>
                  <div className="login-field">
                    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="4.5" y="10" width="15" height="10" rx="2"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10"/></svg>
                    <PasswordInput value={admin.password} onChange={(e) => admin.setPassword(e.target.value)} placeholder="管理员密码" ariaLabel="管理员密码" autoComplete="current-password"/>
                  </div>
                  <button className="login-submit" type="submit" disabled={admin.busy || !admin.loginName.trim() || !admin.password}>
                    {admin.busy ? '登录中…' : '登 录'}
                  </button>
                </form>
                {admin.error ? <div className="login-error">{admin.error}</div> : null}
                <div className="login-note">登录成功后进入管理后台，用户会话不受影响</div>
                <button className="login-back" onClick={() => setMode('user')}>
                  返回用户登录
                </button>
              </>) : (<>
                <AccountCard variant="login" onLoggedIn={onLoggedIn}/>
                {onGuest ? (<div className="login-guest-wrap" style={{ marginTop: 14, textAlign: 'center' }}>
                    <button type="button" className="login-back" onClick={onGuest}>
                      游客体验 · 先看看
                    </button>
                    <div className="login-note" style={{ marginTop: 6 }}>
                      游客数据仅存本机，随时可在「个人 → 账号」登录同步
                    </div>
                  </div>) : null}
              </>)}
          </div>
        </main>
      </div>
    </div>);
}
