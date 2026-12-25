import { useEffect, useMemo, useRef, useState } from 'react';
import { byId } from '../engine/exercises.js';
import { weekdayName } from '../engine/goals.js';
import { todayIso, weekdayOf } from '../engine/time.js';
import { mondayOf, weekDates } from '../engine/weekplan.js';
import { METHOD_LIST } from '../engine/splits.js';
import './adjust-board.css';

function Icon({ name, size = 16 }) {
    const paths = {
        back: <path d="m14.5 5-7 7 7 7"/>,
        plus: <path d="M12 5v14M5 12h14"/>,
        edit: <><path d="M4 20h4L18.5 9.5l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></>,
        grip: <><path d="M9.5 7h.01M14.5 7h.01M9.5 12h.01M14.5 12h.01M9.5 17h.01M14.5 17h.01"/></>,
        close: <path d="M6 6l12 12M18 6 6 18"/>,
        spark: <path d="m12 2.8 1.8 5.2 5.2 1.8-5.2 1.8L12 16.8l-1.8-5.2L5 9.8l5.2-1.8L12 2.8Z"/>
    }[name];
    return (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths}</svg>);
}

function doseText(ex) {
    if (!ex)
        return '';
    if (ex.pattern === 'cardio')
        return '按分钟做';
    return `${ex.sets ?? '—'} 组 × ${ex.reps ?? '—'}`;
}

/** 从肌肉名猜一个部位小标，猜不到就写「练」 */
function areaOf(ex) {
    const text = (ex?.muscles ?? []).join(' ');
    if (/胸/.test(text))
        return '胸';
    if (/背|斜方|竖脊/.test(text))
        return '背';
    if (/肩|三角/.test(text))
        return '肩';
    if (/二头|三头|肱|前臂/.test(text))
        return '臂';
    if (/股四|腘绳|小腿|腿/.test(text))
        return '腿';
    if (/臀/.test(text))
        return '臀';
    if (/腹|核心/.test(text))
        return '核';
    if (/心|有氧/.test(text))
        return '氧';
    return '练';
}

/**
 * 「调整」页：最上面「智能安排」平时收着，展开后先选方式，再去动作库挑动作，最后按方式重排；
 * 下面是一周七天，把某天的训练整块拖到另一天就换过去；
 * 再往下是这天的动作，拖动手柄可以调顺序，往上拖到某一天就挪到那天。
 */
export default function AdjustBoardPage({
    weekPlan,
    profile,
    favorites = [],
    returnedPicks = null,
    returnedMethod = null,
    onConsumePicks,
    onMoveDay,
    onEditDays,
    onAddExercises,
    onOpenMoves,
    onApply,
    onBack
}) {
    const today = todayIso();
    const dates = useMemo(() => (weekPlan ? weekDates(weekPlan.weekStart) : weekDates(mondayOf(today))), [weekPlan, today]);
    const [sel, setSel] = useState(() => (dates.includes(today) ? today : (dates[0] ?? today)));
    const [smartOpen, setSmartOpen] = useState(Boolean(returnedPicks));
    const [method, setMethod] = useState(returnedMethod ?? profile?.method ?? 'ppl');
    const [picks, setPicks] = useState(() => [...(returnedPicks ?? profile?.methodPicks ?? [])]);

    // 从动作库挑完回来：接住结果并展开智能安排
    useEffect(() => {
        if (!returnedPicks)
            return;
        setPicks([...returnedPicks]);
        if (returnedMethod)
            setMethod(returnedMethod);
        setSmartOpen(true);
        onConsumePicks?.();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [returnedPicks, returnedMethod]);

    useEffect(() => {
        if (dates.length && !dates.includes(sel))
            setSel(dates[0]);
    }, [dates, sel]);

    const day = weekPlan?.days?.[sel] ?? null;
    const ids = day?.exerciseIds ?? [];
    const items = ids.map(byId).filter(Boolean);
    const totalSets = items.reduce((n, ex) => n + (Number(ex.sets) || 0), 0);

    /* ---------------- 拖动 ---------------- */
    const drag = useRef(null);
    const suppressClick = useRef(false);
    const [ghost, setGhost] = useState(null);
    const [over, setOver] = useState(null);

    const startDrag = (event, kind, date, id, label) => {
        if (event.pointerType === 'mouse' && event.button !== 0)
            return;
        drag.current = { kind, date, id, label, x: event.clientX, y: event.clientY, moved: false };
        try {
            event.currentTarget.setPointerCapture(event.pointerId);
        }
        catch {
            /* 某些内嵌浏览器不支持，退回不捕获也能拖 */
        }
    };
    const moveDrag = (event) => {
        const d = drag.current;
        if (!d)
            return;
        if (!d.moved && Math.hypot(event.clientX - d.x, event.clientY - d.y) < 8)
            return;
        d.moved = true;
        setGhost({ label: d.label, x: event.clientX, y: event.clientY, kind: d.kind });
        const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('[data-drop]');
        setOver(hit ? hit.getAttribute('data-drop') : null);
    };

    /** 把一个动作从 from 天挪到 to 天：toId 是落点那个动作的 id，null 表示排到最后 */
    const moveExercise = (fromDate, exId, toDate, toId) => {
        const fromIds = [...(weekPlan?.days?.[fromDate]?.exerciseIds ?? [])];
        const fromIdx = fromIds.indexOf(exId);
        if (fromIdx < 0)
            return;

        if (fromDate === toDate) {
            const rest = fromIds.filter((x) => x !== exId);
            const at = toId && toId !== 'end' ? rest.indexOf(toId) : -1;
            const insert = at < 0 ? rest.length : at;
            const next = [...rest.slice(0, insert), exId, ...rest.slice(insert)];
            if (next.join() !== fromIds.join())
                onEditDays?.({ [fromDate]: next });
            return;
        }

        const toIds = [...(weekPlan?.days?.[toDate]?.exerciseIds ?? [])];
        const at = toId && toId !== 'end' ? toIds.indexOf(toId) : -1;
        const insert = at < 0 ? toIds.length : at;
        const nextTo = [...toIds.slice(0, insert), exId, ...toIds.slice(insert)];
        onEditDays?.({
            [fromDate]: fromIds.filter((x) => x !== exId),
            [toDate]: [...new Set(nextTo)]
        });
    };

    const endDrag = () => {
        const d = drag.current;
        const key = over;
        drag.current = null;
        setGhost(null);
        setOver(null);
        if (!d || !d.moved || !key)
            return;
        suppressClick.current = true;
        setTimeout(() => { suppressClick.current = false; }, 60);
        const target = String(key);

        if (target.startsWith('day:')) {
            const to = target.slice(4);
            if (!to || to === d.date)
                return;
            // 整天拖过去：对方有安排就互换，是休息日就把这天挪过去
            if (d.kind === 'day')
                onMoveDay?.(d.date, to);
            else
                moveExercise(d.date, d.id, to, null);
            return;
        }

        const [, toDate, toId] = target.split(':');
        if (!toDate || d.kind !== 'ex')
            return;
        moveExercise(d.date, d.id, toDate, toId);
    };

    const onDayChip = (date) => {
        if (suppressClick.current)
            return;
        setSel(date);
    };

    const selectedCount = picks.filter((id) => byId(id)).length;
    const methodName = METHOD_LIST.find((m) => m.id === method)?.name ?? method;

    return (<div className={`ab-page${ghost ? ' is-dragging' : ''}`} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
      <header className="ab-head">
        <button type="button" className="ab-back" onClick={onBack}>
          <Icon name="back" size={18}/>
          返回
        </button>
        <div className="ab-title">
          <span className="ab-eyebrow">WEEK PLAN</span>
          <h1>调整</h1>
        </div>
        <span className="ab-week num">{dates[0]?.slice(5)} ~ {dates[6]?.slice(5)}</span>
      </header>

      <section className={`ab-smart${smartOpen ? ' on' : ''}`}>
        <button type="button" className="ab-smart-head" aria-expanded={smartOpen} onClick={() => setSmartOpen((v) => !v)}>
          <span className="ab-smart-ico" aria-hidden="true"><Icon name="spark" size={15}/></span>
          <span className="ab-smart-copy">
            <b>智能安排</b>
            <small>选一种方式，把挑好的动作摊到一周</small>
          </span>
          <span className={`ab-caret${smartOpen ? ' up' : ''}`} aria-hidden="true">▾</span>
        </button>

        {smartOpen ? (<div className="ab-smart-body">
            <div className="ab-methods" role="radiogroup" aria-label="训练方式">
              {METHOD_LIST.map((m) => (<button key={m.id} type="button" role="radio" aria-checked={method === m.id} className={`ab-method${method === m.id ? ' on' : ''}`} onClick={() => setMethod(m.id)}>
                  <b>{m.name}</b>
                  <em>{m.daysLabel}</em>
                </button>))}
            </div>

            <div className="ab-picks-row">
              <span className="ab-picks-count">已挑 <b className="num">{selectedCount}</b> 个动作</span>
              <button type="button" className="ab-pick" onClick={() => onOpenMoves?.(picks, method)}>
                挑选动作
                <span aria-hidden="true">›</span>
              </button>
            </div>

            {selectedCount ? (<div className="ab-chip-wrap">
                {picks.filter((id) => byId(id)).map((id) => (<span className="ab-chip" key={id}>
                    {byId(id)?.name}
                    <button type="button" onClick={() => setPicks((cur) => cur.filter((x) => x !== id))} aria-label={`去掉 ${byId(id)?.name}`}>×</button>
                  </span>))}
              </div>) : <p className="ab-empty ab-empty-sm">还没挑动作；不挑就按这个方式的默认安排排。</p>}

            <button type="button" className="ab-apply" onClick={() => onApply?.(method, picks)}>
              按「{methodName}」重排这一周
            </button>
            <p className="ab-note">重排只改这一周和今天之后还没开练的表；已经记过的组和历史记录都不动。</p>
          </div>) : null}
      </section>

      <p className="ab-hint">拖「天」换训练日，拖「动作」调顺序；动作往上拖到某一天，就挪到那天去。</p>

      <section className="ab-days" role="tablist" aria-label="本周日期">
        {dates.map((date) => {
            const d = weekPlan?.days?.[date] ?? null;
            const n = d?.exerciseIds?.length ?? 0;
            const cls = [
                'ab-day',
                date === sel ? 'on' : '',
                date === today ? 'today' : '',
                d ? 'has' : 'rest',
                over === `day:${date}` ? 'over' : ''
            ].filter(Boolean).join(' ');
            return (<button key={date} type="button" role="tab" aria-selected={date === sel} className={cls} data-drop={`day:${date}`} onClick={() => onDayChip(date)} onPointerDown={(e) => startDrag(e, 'day', date, null, `${weekdayName(weekdayOf(date))}的训练`)}>
              <span className="ab-day-name">{weekdayName(weekdayOf(date)).slice(1)}</span>
              <span className="ab-day-num num">{Number(date.slice(8))}</span>
              <span className="ab-day-role">{d ? (d.role?.includes('+') ? d.role.split('+')[0] : d.role) : '休'}</span>
              <span className="ab-day-count num">{n ? `${n} 个` : '—'}</span>
            </button>);
        })}
      </section>

      <section className="ab-panel">
        <div className="ab-panel-head">
          <div className="ab-panel-title">
            <b>{weekdayName(weekdayOf(sel))} · {day?.role ?? '休息日'}</b>
            <small>{items.length ? `${items.length} 个动作 · ${totalSets} 组` : '这天还没安排动作'}</small>
          </div>
          <button type="button" className="ab-add" onClick={() => onAddExercises?.(sel, ids)}>
            <Icon name="edit" size={14}/>
            调整动作
          </button>
        </div>

        <div className="ab-list">
          {items.map((ex, idx) => (<div key={ex.id} className={`ab-row${over === `ex:${sel}:${ex.id}` ? ' over' : ''}`} data-drop={`ex:${sel}:${ex.id}`}>
              <span className="ab-grip" role="button" tabIndex={0} aria-label={`拖动 ${ex.name}（可用上下方向键调整顺序）`} onPointerDown={(e) => startDrag(e, 'ex', sel, ex.id, ex.name)} onKeyDown={(e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                e.preventDefault();
                const target = e.key === 'ArrowUp' ? idx - 1 : idx + 1;
                if (target < 0 || target >= ids.length) return;
                const next = [...ids];
                [next[idx], next[target]] = [next[target], next[idx]];
                onEditDays?.({ [sel]: next });
              }}>
                <Icon name="grip" size={16}/>
              </span>
              <span className="ab-area">{areaOf(ex)}</span>
              <span className="ab-row-main">
                <b>{ex.name}</b>
                <small>{(ex.muscles ?? []).slice(0, 2).join(' · ')} · {doseText(ex)}</small>
              </span>
              <button type="button" className="ab-x" onClick={() => onEditDays?.({ [sel]: ids.filter((x) => x !== ex.id) })} aria-label={`从这天去掉 ${ex.name}`}>
                <Icon name="close" size={13}/>
              </button>
            </div>))}

          {!items.length ? (<p className="ab-empty">空着。可以把别的天的动作拖到这里。</p>) : null}

          {items.length ? (<div className={`ab-tail${over === `ex:${sel}:end` ? ' over' : ''}`} data-drop={`ex:${sel}:end`}>
              <span>拖到这里 = 排到最后</span>
            </div>) : null}
        </div>
      </section>

      {ghost ? (<div className={`ab-ghost${over ? ' on' : ''}`} style={{ left: ghost.x, top: ghost.y }}>
          {ghost.kind === 'day' ? '↔' : '⠿'} {ghost.label}
        </div>) : null}
    </div>);
}
