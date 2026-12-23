import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Notice } from '../components/ui.jsx';
import { createProOrder, orderStatus, readPlan, refreshOrder, sessionToken } from '../api/account.js';
import './member.css';

/** 从支付宝回来时用这一单查一次到账，和账号卡里那套是同一个 key */
const ORDER_KEY = 'fitplan.order';

const BENEFITS = [
    { ico: '☁', title: '云端整份备份', desc: '换手机、重装浏览器，把记录整份拉回来' },
    { ico: '↗', title: '长期趋势与周报', desc: '免费版只留最近 7 天，Pro 能看近 12 周' },
    { ico: '✦', title: 'AI 教练', desc: '说一句就改计划、记训练、记跑步太极' },
    { ico: '∞', title: '不限期数地用', desc: '订阅期内所有功能都在，不额外收费' }
];

function day(v) {
    if (!v)
        return '—';
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString('zh-CN');
}

export default function MemberPage({ onGo, onLoggedOut }) {
    const [plan, setPlan] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState('');
    const [error, setError] = useState('');
    const loggedIn = Boolean(sessionToken());

    const load = useCallback(async () => {
        if (!sessionToken()) {
            setPlan(null);
            setLoading(false);
            return;
        }
        try {
            setPlan(await readPlan());
        }
        catch (e) {
            // 会话过期：当作没登录，让用户先去账号页
            if (e && (e.status === 401 || e.status === 403)) {
                onLoggedOut?.();
            }
            setPlan(null);
        }
        finally {
            setLoading(false);
        }
    }, [onLoggedOut]);

    useEffect(() => {
        void load();
    }, [load]);

    // 从收银台回来：查一次这一单，成功了就把状态刷新过来
    useEffect(() => {
        const no = localStorage.getItem(ORDER_KEY);
        if (!no)
            return undefined;
        let cancelled = false;
        void (async () => {
            let state = await orderStatus(no).catch(() => null);
            if (cancelled)
                return;
            for (let i = 0; i < 3 && state && state.status !== 'paid' && state.status !== 'closed' && !cancelled; i += 1) {
                await new Promise((r) => setTimeout(r, 2000));
                state = await refreshOrder(no).catch(() => state);
            }
            if (cancelled || !state)
                return;
            if (state.status === 'paid') {
                localStorage.removeItem(ORDER_KEY);
                setMsg('开通成功，Pro 权益已经生效。');
                void load();
            }
            else if (state.status === 'closed') {
                localStorage.removeItem(ORDER_KEY);
                setError('这一单已经关闭，没有扣款。');
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [load]);

    const buy = async () => {
        setBusy(true);
        setError('');
        setMsg('');
        try {
            const o = await createProOrder();
            localStorage.setItem(ORDER_KEY, o.outTradeNo);
            window.location.href = o.url;
        }
        catch (e) {
            setError(e.message);
            setBusy(false);
        }
    };

    if (loading) {
        return (<div className="member-page">
        <Card className="member-loading">读一下订阅状态…</Card>
      </div>);
    }

    if (!loggedIn || !plan) {
        return (<div className="member-page">
        <Card className="member-hero is-free">
          <div className="member-hero-top">
            <span className="member-plan">还没登录</span>
          </div>
          <p className="member-hero-line">订阅是挂在账号上的，先登录再看能不能开通。</p>
          <Button variant="primary" onClick={() => onGo('#/settings/account')}>去登录 / 注册</Button>
        </Card>
        <Benefits/>
      </div>);
    }

    const isPro = plan.plan === 'pro';
    const price = plan.price ?? { yuan: 8, days: 30 };
    const payReady = plan.payReady === true;

    return (<div className="member-page">
      <Card className={`member-hero${isPro ? ' is-pro' : ' is-free'}`}>
        <div className="member-hero-top">
          <span className="member-plan">{isPro ? 'Pro 会员' : '免费版'}</span>
          {isPro ? <span className="member-expire num">到 {day(plan.expiresAt)}</span> : null}
        </div>
        <p className="member-hero-line">
          {isPro
                ? '订阅期内这些功能都能用，到期前再来续就好。'
                : '免费版能记训练、看最近 7 天；升级后能长期看趋势，也能把记录整份搬到别的设备。'}
        </p>
        <div className="member-buy">
          <span className="member-price num">¥{price.yuan}<i> / {price.days} 天</i></span>
          <Button variant="primary" onClick={() => void buy()} disabled={busy || !payReady}>
            {busy ? '正在下单…' : isPro ? `续 ${price.days} 天` : '开通 Pro'}
          </Button>
        </div>
        {!payReady ? (<p className="member-pay-off">支付通道还没接通，先看得到、暂时点不了。</p>) : null}
      </Card>

      {msg ? <Notice tone="ok" className="member-notice">{msg}</Notice> : null}
      {error ? <Notice tone="warn" className="member-notice">{error}</Notice> : null}

      <Benefits/>

      <Card className="member-fineprint">
        <div className="small muted">订阅只跟账号绑定，换设备登录同一个账号就还在。</div>
        <div className="small muted">到期不自动续费，不会悄悄扣钱。</div>
        <div className="small muted">训练记录本身永远是你的，存在本机；云端那份随时能删。</div>
      </Card>
    </div>);
}

function Benefits() {
    return (<Card className="member-benefits">
      <div className="member-benefits-title">Pro 里有什么</div>
      {BENEFITS.map((b) => (<div className="member-benefit" key={b.title}>
          <span className="member-benefit-ico" aria-hidden="true">{b.ico}</span>
          <div>
            <b>{b.title}</b>
            <span className="small muted">{b.desc}</span>
          </div>
        </div>))}
    </Card>);
}
