import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import './action-deck.css';

const AREA_TINT = {
    胸: '#dfb07a',
    背: '#b9b3a3',
    肩: '#dfc06d',
    臂: '#d5b08b',
    腿: '#b7c49c',
    臀: '#d8a9a1',
    核: '#c7bca8',
    氧: '#a9c2b7'
};

/** 牌桌一直在滑：每秒漂移多少像素（换算成「每秒多少张」再按卡距走） */
const DRIFT_PX_PER_S = 28;
/** 手指要移动超过这个距离才算拖动，避免把点击吃掉 */
const DRAG_SLOP = 6;
/** 牌从这个距离开始淡出，到 EDGE 完全隐去 */
const FADE_FROM = 1.58;
const FADE_TO = 1.9;
/** 只有正对镜头这一张露删除按钮，边上滑过的牌不给误触的机会 */
const X_MAX_DIST = 0.34;

/** 把「第几张」换算成最短有向距离，保证两张在左、两张在右 */
function wrapDistance(value, total) {
    if (total <= 1)
        return 0;
    const half = total / 2;
    let d = ((value % total) + total) % total;
    if (d > half)
        d -= total;
    return d;
}

/**
 * 运动页的动作牌：像摊开的一手牌，中间一张正，左右各一张斜着并排。
 * 2026-12-05：不再「每 6 秒翻一张」，改成一直匀速滑动——
 * requestAnimationFrame 每帧只改 transform/opacity（不触发 React 重渲染），
 * 位置是浮点的，牌走到边上自动从另一侧回来，淡入淡出接上。
 * 手可以拖，松手后不吸附，接着按原速度继续滑。
 */
export default function ActionCardDeck({ cards, onOpen, onRemove, onAdd }) {
    const n = cards.length;
    const [dragging, setDragging] = useState(false);
    const [width, setWidth] = useState(360);
    const stage = useRef(null);
    const nodes = useRef([]);
    const xs = useRef([]);
    const pos = useRef(0);
    const geom = useRef({ cardW: 108, step: 110, still: true, n: 0 });
    const drag = useRef(null);
    const moved = useRef(false);
    const suppress = useRef(false);
    const onScreen = useRef(true);

    useEffect(() => {
        const el = stage.current;
        if (!el)
            return;
        const measure = () => setWidth(el.clientWidth || 360);
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        // 滑出屏幕就停下，省电；回到视野再继续
        const io = typeof IntersectionObserver === 'function'
            ? new IntersectionObserver(([entry]) => {
                onScreen.current = entry.isIntersecting;
            })
            : null;
        io?.observe(el);
        return () => {
            ro.disconnect();
            io?.disconnect();
        };
    }, []);

    const stageW = Math.max(280, width);
    const cardW = Math.max(96, Math.min(122, stageW * 0.315));
    // 卡高跟着宽度走，但不超过牌桌高度，宽屏也不会顶到上下两行
    const cardH = Math.min(Math.round(cardW * 1.28), 146);
    const step = cardW * 1.04;
    const still = n <= 2;
    geom.current = { cardW, cardH, step, still, n };

    /** 删除按钮只跟着正对镜头那张出现，边上的牌不给误触 */
    const paintX = useCallback((i, show) => {
        const btn = xs.current[i];
        if (!btn)
            return;
        btn.style.opacity = show ? '' : '0';
        btn.style.pointerEvents = show ? '' : 'none';
    }, []);

    /** 每帧只写样式：浮点位置 → 位移/倾斜/缩放/透明度 */
    const paint = useCallback(() => {
        const g = geom.current;
        const list = nodes.current;
        for (let i = 0; i < list.length; i += 1) {
            const el = list[i];
            if (!el)
                continue;
            if (g.still) {
                const x = (i - (g.n - 1) / 2) * (g.cardW + 10);
                el.style.transform = `translate(-50%,-50%) translate3d(${x}px,0,0)`;
                el.style.opacity = '1';
                el.style.zIndex = String(90 - i);
                el.style.pointerEvents = '';
                paintX(i, true);
                continue;
            }
            const d = wrapDistance(i - pos.current, g.n);
            const ad = Math.abs(d);
            const x = d * g.step;
            const y = Math.min(ad, 2) * 6;
            const tilt = d * 8;
            const scale = Math.max(0.72, 1 - 0.19 * Math.min(ad, 2));
            const fade = Math.max(0, Math.min(1, (FADE_TO - ad) / (FADE_TO - FADE_FROM)));
            el.style.transform = `translate(-50%,-50%) translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${tilt.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
            el.style.opacity = fade.toFixed(3);
            el.style.zIndex = String(Math.round(100 - ad * 10));
            el.style.pointerEvents = fade > 0.05 ? '' : 'none';
            paintX(i, ad < X_MAX_DIST);
        }
    }, [paintX]);

    useEffect(() => {
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
        let raf = 0;
        let last = performance.now();
        const frame = (now) => {
            const dt = Math.min(64, Math.max(0, now - last)) / 1000;
            last = now;
            const g = geom.current;
            // 拖动中、数量太少、滑出屏幕、或者用户关了动效：就停在原地
            if (!reduce && !drag.current && onScreen.current && !g.still && g.n > 1) {
                pos.current += (DRIFT_PX_PER_S * dt) / g.step;
                // 位置只关心「第几张」的小数部分，别让数字一直涨
                if (pos.current > g.n * 64 || pos.current < -g.n * 64)
                    pos.current %= g.n;
            }
            paint();
            raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
        return () => cancelAnimationFrame(raf);
    }, [paint]);

    const startDrag = (event) => {
        if (event.pointerType === 'mouse' && event.button !== 0)
            return;
        // pointerdown 时 event.target 还是手指下面那个元素；一旦 setPointerCapture，
        // 之后的 pointerup / click 都会被牌桌接走，所以先把落点记下来。
        drag.current = { x: event.clientX, base: pos.current, target: event.target };
        moved.current = false;
        suppress.current = false;
        setDragging(true);
        event.currentTarget.setPointerCapture?.(event.pointerId);
    };
    const moveDrag = (event) => {
        if (!drag.current)
            return;
        const dx = event.clientX - drag.current.x;
        if (!moved.current && Math.abs(dx) > DRAG_SLOP) {
            moved.current = true;
            suppress.current = true;
        }
        if (moved.current)
            pos.current = drag.current.base - dx / geom.current.step;
    };
    const endDrag = (event) => {
        const d = drag.current;
        if (!d)
            return;
        drag.current = null;
        setDragging(false);
        event.currentTarget.releasePointerCapture?.(event.pointerId);
        // pointercancel（来电话、手势被打断）不算点牌
        if (event.type === 'pointercancel' || moved.current || !d.target)
            return;
        const xBtn = d.target.closest?.('.ac-x');
        const cardEl = d.target.closest?.('.ac-card');
        const card = cards.find((c) => c.exId === cardEl?.getAttribute('data-exid'));
        if (!card)
            return;
        // 因为指针捕获，× 的 click 收不到，这里一并处理
        if (xBtn)
            onRemove?.(card);
        else
            onOpen?.(card);
    };
    const tapCard = (card) => {
        if (suppress.current) {
            suppress.current = false;
            return;
        }
        onOpen?.(card);
    };

    const hint = !cards.length
        ? '还没有动作，去动作库挑几个'
        : still
            ? '点牌看计划，× 删掉'
            : '左右拖、点牌看计划';

    return (<section className={`ac-deck${dragging ? ' is-dragging' : ''}${still ? ' is-still' : ''}${cards.length ? '' : ' is-empty'}`} aria-label="今天的动作牌">
      <img className="ac-deck-hero" src="/images/helmet-card.jpg" alt="" aria-hidden="true" decoding="async"/>
      <div className="ac-grid" aria-hidden="true"/>
      <div className="ac-top">
        <span className="ac-eyebrow">今天的动作</span>
        <span className="ac-count num">{cards.length} 个动作</span>
        <button type="button" className="ac-top-add" onClick={onAdd} aria-label="调整这一天的动作">
          <Pencil size={11}/>
          调整动作
        </button>
      </div>
      <div className="ac-stage" ref={stage} onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
        {cards.map((card, i) => {
            const area = card.area || '训练';
            return (<article key={card.key} data-exid={card.exId} ref={(el) => {
                    nodes.current[i] = el;
                    xs.current[i] = el ? el.querySelector('.ac-x') : null;
                }} className={`ac-card${card.done ? ' is-done' : ''}`} style={{
                    width: cardW,
                    height: cardH,
                    '--card-tint': AREA_TINT[area] ?? '#c9c0ac'
                }}>
              <div className="ac-card-face">
                <button type="button" className="ac-hit" onClick={() => tapCard(card)} aria-label={`查看 ${card.name} 的动作详情`}/>
                <div className="ac-card-top">
                  <span className="ac-area">{area}</span>
                </div>
                <button type="button" className="ac-x" aria-label={`删除 ${card.name}`} onClick={(e) => {
                    e.stopPropagation();
                    onRemove?.(card);
                }}>
                  <X size={12}/>
                </button>
                <div className="ac-card-name">{card.name}</div>
                <div className="ac-card-muscles">{card.muscles?.slice(0, 2).join(' · ') || '自选动作'}</div>
                {card.done ? (<div className="ac-done">
                    <span className="ac-done-mark"><Check size={9} strokeWidth={3.2}/></span>
                    已完成
                  </div>) : null}
                <div className="ac-card-dose">
                  <b className="num">{card.sets ?? '—'}</b>
                  <span>组</span>
                  <i>×</i>
                  <b className="num">{card.reps ?? '—'}</b>
                  <span>次</span>
                </div>
              </div>
            </article>);
        })}

        {cards.length === 0 ? (<article className="ac-card ac-plus" style={{
                width: cardW,
                height: cardH
            }}>
          <button type="button" className="ac-plus-btn" onClick={onAdd} aria-label="去动作库调整动作">
            <span className="ac-plus-ring"><Pencil size={24}/></span>
            <b>调整动作</b>
            <small>去动作库挑</small>
          </button>
        </article>) : null}
      </div>
      <p className="ac-hint">{hint}</p>
    </section>);
}
