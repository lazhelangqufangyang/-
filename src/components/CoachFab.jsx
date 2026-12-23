import { useCallback, useEffect, useRef, useState } from 'react';
import { aiErrorText, askCoach, readAiStatus } from '../coach/llm.js';
import './coach-fab.css';

const SIZE = 52;
const KEY = 'fitplan.coachFab';

/**
 * 进页面冒的那个小气泡：两句随机挑一个。
 * 教练问答和照片估热量都从这个 AI 入口进，随机出现能让人先知道这两个能力都在。
 */
const HINTS = [
    { key: 'ask', label: '热量详情问教练' },
    { key: 'photo', label: '照片识别热量' }
];

function pickHint() {
    return HINTS[Math.floor(Math.random() * HINTS.length)];
}

function CameraMark() {
    return (<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.6 8.6h3.2l1.5-2.1h6.4l1.5 2.1h3.2a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H3.6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1Z"/>
      <circle cx="11.5" cy="13.4" r="3.2"/>
    </svg>);
}

/** 页面整体有 zoom:0.8 时，fixed 元素的坐标会被一起缩放，得先换算成布局坐标 */
function zoomOf() {
    try {
        const z = parseFloat(getComputedStyle(document.documentElement).zoom || '1');
        return Number.isFinite(z) && z > 0 ? z : 1;
    }
    catch {
        return 1;
    }
}

function loadPos() {
    try {
        const raw = localStorage.getItem(KEY);
        const p = raw ? JSON.parse(raw) : null;
        if (p && Number.isFinite(p.x) && Number.isFinite(p.y))
            return { x: p.x, y: p.y };
    }
    catch {
        /* 存储不可用就落回右下角 */
    }
    return null;
}

/**
 * 饮食页右下角的教练悬浮钮：拖到哪儿停哪儿，贴边吸成半个圆。
 * 点一下就在原地弹一张小卡片把答案给出来，不跳转到教练页。
 */
export default function CoachFab({ question, coachState, onPhoto }) {
    const [pos, setPos] = useState(loadPos);
    const [sheet, setSheet] = useState(false);
    const [loading, setLoading] = useState(false);
    const [answer, setAnswer] = useState('');
    const [error, setError] = useState('');
    // 今天还能问几次：进页面就问一次，用完就别再点进去白等
    const [quota, setQuota] = useState(null);
    // 进页面先自己亮一下，2 秒后收起来：两句随机一个。
    // 2026-12-07：不再写「只看一次」的标记 —— 写过一次就再也不冒，看着像坏了；
    // 气泡只停 1.7 秒、点一下就开，重复出现并不挡事。
    const [hint, setHint] = useState(pickHint);
    const drag = useRef(null);
    const moved = useRef(false);

    useEffect(() => {
        void readAiStatus()
            .then((s) => setQuota({ ready: s?.ready !== false, limit: s?.limit ?? null, remaining: s?.remaining ?? null }))
            .catch(() => undefined);
    }, []);

    useEffect(() => {
        const t = setTimeout(() => setHint(null), 2000);
        return () => clearTimeout(t);
    }, []);

    const exhausted = quota && quota.remaining === 0;

    const clamp = useCallback((x, y) => {
        const z = zoomOf();
        const vw = window.innerWidth / z;
        const vh = window.innerHeight / z;
        const bottom = 96;
        return {
            x: Math.min(Math.max(x, 6 - SIZE / 2), vw - SIZE / 2 - 6),
            y: Math.min(Math.max(y, 8), vh - bottom - SIZE)
        };
    }, []);

    // 第一次挂载：没存过位置就贴在右下角
    useEffect(() => {
        if (pos)
            return;
        const z = zoomOf();
        setPos(clamp(window.innerWidth / z - SIZE - 14, window.innerHeight / z - 96 - SIZE - 14));
    }, [pos, clamp]);

    const open = async () => {
        setSheet(true);
        setAnswer('');
        setError('');
        // 次数用完了就别发请求：直接告诉用户，省得白等一圈还报「失败」
        if (exhausted) {
            setError('今天的 AI 问答次数用完了，明天自动恢复。这段时间记饮食、改计划都不受影响。');
            return;
        }
        setLoading(true);
        try {
            const res = await askCoach(coachState, question);
            setAnswer(res?.reply ?? '没有拿到回答。');
            if (res?.remaining != null)
                setQuota((q) => ({ ready: true, limit: q?.limit ?? null, remaining: res.remaining }));
        }
        catch (e) {
            setError(aiErrorText(e));
            // 429＝这一下刚好把次数用光，后面的点按就不用再发请求了
            if (e?.status === 429)
                setQuota((q) => ({ ready: true, limit: q?.limit ?? null, remaining: 0 }));
        }
        finally {
            setLoading(false);
        }
    };

    const onDown = (e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        const z = zoomOf();
        drag.current = {
            dx: e.clientX / z - (pos?.x ?? 0),
            dy: e.clientY / z - (pos?.y ?? 0),
            sx: e.clientX,
            sy: e.clientY
        };
        moved.current = false;
    };
    const onMove = (e) => {
        if (!drag.current)
            return;
        const dist = Math.hypot(e.clientX - drag.current.sx, e.clientY - drag.current.sy);
        if (dist < 4 && !moved.current)
            return;
        moved.current = true;
        const z = zoomOf();
        setPos(clamp(e.clientX / z - drag.current.dx, e.clientY / z - drag.current.dy));
    };
    const onUp = () => {
        if (!drag.current)
            return;
        drag.current = null;
        if (moved.current) {
            // 贴边吸成半个圆
            setPos((p) => {
                if (!p)
                    return p;
                const z = zoomOf();
                const vw = window.innerWidth / z;
                let x = p.x;
                if (x <= 14)
                    x = -SIZE / 2 + 4;
                else if (x >= vw - SIZE - 14)
                    x = vw - SIZE / 2 - 4;
                const next = { ...p, x };
                try {
                    localStorage.setItem(KEY, JSON.stringify(next));
                }
                catch {
                    /* 存不了就只影响下次 */
                }
                return next;
            });
            return;
        }
        void open();
    };

    if (!pos)
        return null;
    // 没登录就没有额度可用：别在饮食页挂一个点了只会报错的钮
    if (quota?.loggedIn === false)
        return null;

    return (<>
      <div className="coach-fab-wrap" style={{ left: `${pos.x}px`, top: `${pos.y}px` }}>
        {hint ? (<button type="button" className={`coach-fab-hint${hint.key === 'photo' ? ' is-photo' : ''}`} onClick={() => {
                setHint(null);
                // 照片那条点回饮食页的拍照入口：带一个「到教练页先拍照」的意图过去
                if (hint.key === 'photo')
                    onPhoto?.();
                else
                    void open();
            }}>
            <span className="coach-fab-hint-mark" aria-hidden="true">
              {hint.key === 'photo' ? <CameraMark/> : '✦'}
            </span>
            {hint.label}
          </button>) : null}
        <button type="button" className={`coach-fab${exhausted ? ' out' : ''}`} aria-label="热量详情问教练" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <span className="coach-fab-ring" aria-hidden="true"/>
          <span className="coach-fab-core" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3.2 13.9 9l5.8 1.9-5.8 1.9L12 18.6l-1.9-5.8L4.3 10.9 10.1 9 12 3.2Z"/>
              <path d="M18.6 3.4v2.6M20.9 4.7h-2.6" opacity="0.7"/>
            </svg>
          </span>
        </button>
      </div>

      {sheet ? (<div className="coach-fab-mask" role="dialog" aria-modal="true" aria-label="热量详情" onClick={() => setSheet(false)}>
          <div className="coach-fab-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="coach-fab-head">
              <span className="coach-fab-badge">教练</span>
              <b>热量详情问教练</b>
              <button type="button" className="coach-fab-x" onClick={() => setSheet(false)} aria-label="关闭">✕</button>
            </div>
            <p className="coach-fab-q">{question}</p>
            {exhausted ? (<div className="coach-fab-quota">
                <span className="coach-fab-quota-mark" aria-hidden="true">✦</span>
                <b>今天的提问已用完</b>
                <small>明天零点恢复 · 记饮食、改计划、看热量参考都不受影响</small>
              </div>) : null}
            {loading ? (<p className="coach-fab-loading">正在看你的记录…</p>) : null}
            {error ? (<p className="coach-fab-err">{error}</p>) : null}
            {answer ? (<div className="coach-fab-answer">{answer}</div>) : null}
            <p className="coach-fab-note">
              {quota && quota.remaining > 0 ? `今天还剩 ${quota.remaining} 次问答 · ` : ''}
              AI 回答是参考，不是诊断；数值是估算，看趋势不看个位。
            </p>
          </div>
        </div>) : null}
    </>);
}
