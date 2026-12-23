import { useEffect, useRef, useState } from 'react';
const TICK = 18;
/**
 * 刻度尺选数值：中间那条金线指着哪个刻度就是哪个数。
 * 值存字符串，空串是「这一项没答」—— 跳过整问时靠它区分 0 和没填。
 *
 * 两个坑已经填上：
 * 1. 以前挂载时把滚动条放到「刻度中点」，但显示还是「没选」：用户滚一下，值直接从空跳到 52 岁。
 *    现在改成停在合理默认值上（可传 fallback），并且先把那个值以灰色预览出来，滚动了才算真的选了。
 * 2. 以前只能用滚轮/手指滑，鼠标拖不动。现在按住即可左右拖。
 */
export default function Ruler({ label, unit, min, max, step = 1, every = 5, value, onChange, fallback = null, hint = false }) {
    const track = useRef(null);
    const hold = useRef(0);
    const drag = useRef(null);
    const count = Math.round((max - min) / step) + 1;
    const shown = value.trim() === '' ? null : Number(value);
    const current = shown !== null && Number.isFinite(shown) ? shown : null;
    const startVal = fallback ?? Math.round((min + max) / 2);
    const idxOf = (v) => Math.min(count - 1, Math.max(0, Math.round((v - min) / step)));
    const valOf = (i) => Math.round((min + i * step) * 10) / 10;
    // 没选的时候，把指针位置对应的值当「预览」显示，别让指针指着 52 岁、标题却写没选
    const [preview, setPreview] = useState(() => startVal);
    const place = (i) => {
        const el = track.current;
        if (!el)
            return;
        // 这次赋值会触发一个 scroll 事件，hold 让它不被当成用户改过
        hold.current = Date.now();
        el.scrollLeft = i * TICK;
    };
    useEffect(() => {
        if (current === null) {
            place(idxOf(startVal));
            setPreview(valOf(idxOf(startVal)));
        }
        else {
            place(idxOf(current));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    // 值被清空后尺子回到默认预览位置，别让指针停在原来那个数上
    useEffect(() => {
        if (value.trim() !== '')
            return;
        const i = idxOf(startVal);
        place(i);
        setPreview(valOf(i));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value, count]);
    const onScroll = () => {
        const el = track.current;
        if (!el)
            return;
        const i = Math.min(count - 1, Math.max(0, Math.round(el.scrollLeft / TICK)));
        const v = valOf(i);
        setPreview(v);
        if (Date.now() - hold.current < 160)
            return;
        if (v !== current)
            onChange(String(v));
    };
    // 鼠标：按住拖动。触屏保持原生滚动（带 snap），两种都顺手
    const onPointerDown = (e) => {
        if (e.pointerType !== 'mouse')
            return;
        const el = track.current;
        if (!el)
            return;
        drag.current = { x: e.clientX, left: el.scrollLeft };
        el.setPointerCapture?.(e.pointerId);
        el.classList.add('dragging');
    };
    const onPointerMove = (e) => {
        const el = track.current;
        if (!drag.current || !el)
            return;
        el.scrollLeft = drag.current.left - (e.clientX - drag.current.x);
    };
    const endDrag = () => {
        drag.current = null;
        track.current?.classList.remove('dragging');
    };
    const onKey = (e) => {
        const el = track.current;
        if (!el)
            return;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            const i = idxOf(el.scrollLeft / TICK);
            const next = Math.min(count - 1, Math.max(0, i + (e.key === 'ArrowRight' ? 1 : -1)));
            place(next);
            setPreview(valOf(next));
            onChange(String(valOf(next)));
        }
    };
    const display = current === null ? preview : current;
    return (<div className="ruler">
      <div className="ruler-top">
        <span className="ruler-label">{label}</span>
        <span className={`ruler-val${current === null ? ' ghost' : ''}`}>
          {display} {unit}
        </span>
      </div>
      <div className="ruler-body">
        <div className="ruler-track" ref={track} onScroll={onScroll} tabIndex={0}
             onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}
             onKeyDown={onKey}
             role="group"
             aria-label={`${label}，当前 ${current === null ? `未选择，停在 ${display} ${unit}，左右滑动选择` : `${current} ${unit}`}`}>
          <div className="ruler-ticks">
            {Array.from({ length: count }, (_, i) => {
            const v = valOf(i);
            const major = Math.round(v) % every === 0;
            return (<span key={i} className={`ruler-tick${major ? ' major' : ''}${v === display ? ' active' : ''}`}>
                  {major ? <em>{v}</em> : null}
                </span>);
        })}
          </div>
        </div>
        <span className="ruler-mark" aria-hidden="true"/>
      </div>
      {hint && current === null ? <p className="ruler-tip">左右滑动选择，鼠标可以直接拖</p> : null}
    </div>);
}
