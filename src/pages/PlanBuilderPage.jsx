import { useEffect, useMemo, useState } from 'react';
import { byId } from '../engine/exercises.js';
import { weekdayName } from '../engine/goals.js';
import { METHOD_LIST } from '../engine/splits.js';
import { buildFramework } from '../engine/week.js';
import ConfirmDialog from '../components/ConfirmDialog.tsx';
import './planbuilder.css';

function Icon({ name, size = 16 }) {
    const paths = {
        back: <path d="m14.5 5-7 7 7 7"/>,
        check: <path d="m5 12.5 4.3 4.3L19 7"/>
    }[name];
    return (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths}</svg>);
}

function methodName(id) {
    return METHOD_LIST.find((m) => m.id === id)?.name ?? '三分化（推拉腿）';
}

/**
 * 「调整」页：换训练方式，或者选好想练的动作，按方式自动摊到一周。
 * 选动作走动作库那一页（搜索、部位、收藏都在那儿），挑完回来这里预览。
 */
export default function PlanBuilderPage({
    profile,
    favorites = [],
    framework = null,
    returnedPicks = null,
    returnedMethod = null,
    onConsumeReturnedPicks,
    onBack,
    onApply,
    onOpenMoves
}) {
    const saved = framework?.mode?.picks?.length ? framework.mode.picks : profile.methodPicks ?? [];
    const [step, setStep] = useState(() => (returnedPicks ? 2 : 1));
    const [method, setMethod] = useState(returnedMethod ?? profile.method ?? framework?.mode?.id ?? 'ppl');
    const [picks, setPicks] = useState(() => [...(returnedPicks ?? saved)]);
    const [confirmMethod, setConfirmMethod] = useState(false);

    // 从动作库挑完回来：把选好的动作接回来，并停在选动作这一步
    useEffect(() => {
        if (!returnedPicks)
            return;
        if (returnedMethod)
            setMethod(returnedMethod);
        setPicks([...returnedPicks]);
        setStep(2);
        onConsumeReturnedPicks?.();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [returnedPicks, returnedMethod]);

    const selected = useMemo(() => new Set(picks), [picks]);
    const selectedIds = picks.filter((id) => byId(id));

    const preview = useMemo(() => {
        const p = { ...profile, method, methodPicks: picks };
        return buildFramework(p, profile.goal ?? null, { id: framework?.id, startDate: framework?.startDate }, favorites);
    }, [profile, method, picks, framework, favorites]);

    const toggle = (id) => setPicks((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    const back = () => {
        if (step > 1) {
            setStep(step - 1);
            window.scrollTo(0, 0);
            return;
        }
        onBack?.();
    };
    const next = () => {
        if (step < 3) {
            setStep(step + 1);
            window.scrollTo(0, 0);
            return;
        }
        // 换方式是长期设定：从这周起以后每周都按新方式排，明确问一句再落地
        const cur = profile.method;
        if (cur && cur !== method) {
            setConfirmMethod(true);
            return;
        }
        onApply?.(method, picks);
    };

    return (<div className="pb-page">
      <header className="pb-head">
        <button type="button" className="pb-back" onClick={back}>
          <Icon name="back" size={18}/>
          {step > 1 ? '上一步' : '返回'}
        </button>
        <h1>训练方式</h1>
        <span className="pb-step num">{step} / 3</span>
      </header>

      <main className="pb-body">
        <div className="pb-progress" aria-hidden="true">
          {[1, 2, 3].map((n) => <span key={n} className={n <= step ? 'on' : ''}/>)}
        </div>

        {step === 1 ? (<>
            <div className="pb-intro">
              <span className="pb-eyebrow">训练方式</span>
              <h2>以后怎么练</h2>
              <p>选好方式，之后每周都按它排；随时能回来改。</p>
            </div>
            <div className="pb-method-list">
              {METHOD_LIST.map((m) => (<button key={m.id} type="button" className={`pb-method${method === m.id ? ' on' : ''}`} aria-pressed={method === m.id} onClick={() => setMethod(m.id)}>
                  <span className="pb-method-top">
                    <b>{m.name}</b>
                    <em>{m.daysLabel}</em>
                  </span>
                  <span className="pb-method-intro">{m.intro}</span>
                  <span className="pb-method-fit">适合：{m.suitable}</span>
                </button>))}
            </div>
          </>) : null}

        {step === 2 ? (<>
            <div className="pb-intro">
              <span className="pb-eyebrow">选择动作</span>
              <h2>想练的动作</h2>
              <p>去动作库挑；选中的动作以后每周都会排进去。</p>
            </div>

            <button type="button" className="pb-open" onClick={() => onOpenMoves?.(picks, method)}>
              <span className="pb-open-main">
                <b>去动作库挑动作</b>
                <small>搜索、按部位翻、收藏，都跟动作库那一页一样</small>
              </span>
              <span className="pb-open-arrow" aria-hidden="true">›</span>
            </button>

            <section className="pb-picked">
              <div className="pb-picked-head">
                <b>已选 <span className="num">{selectedIds.length}</span> 个</b>
                {selectedIds.length ? (<button type="button" onClick={() => setPicks([])}>清空</button>) : null}
              </div>
              {selectedIds.length ? (<div className="pb-picked-list">
                  {selectedIds.map((id) => {
                      const ex = byId(id);
                      return (<span className="pb-picked-chip" key={id}>
                        {ex?.name ?? id}
                        <button type="button" onClick={() => toggle(id)} aria-label={`去掉${ex?.name ?? id}`}>×</button>
                      </span>);
                  })}
                </div>) : <p className="pb-empty">还没选动作；不选就按这个方式的默认安排排。</p>}
            </section>

            <p className="pb-tip">动作库里的心形可以收藏动作；器械不满足的动作会在预览里标出来。</p>
          </>) : null}

        {step === 3 ? (<>
            <div className="pb-intro">
              <span className="pb-eyebrow">每周安排</span>
              <h2>以后都按「{methodName(method)}」练</h2>
              <p>{selectedIds.length
                    ? `你选了 ${selectedIds.length} 个动作，下面是一周落位；标「补」的是当天按方式补的默认动作。`
                    : '还没选动作，下面全部按方式的默认安排排。'}</p>
            </div>

            <div className="pb-week">
              {preview.days.map((day) => {
                  const exs = day.exerciseIds.map(byId).filter(Boolean);
                  const pickedHere = exs.filter((ex) => selected.has(ex.id));
                  const filledHere = exs.filter((ex) => !selected.has(ex.id));
                  return (<section className="pb-day" key={day.weekday}>
                    <div className="pb-day-head">
                      <b>{weekdayName(day.weekday)}</b>
                      <span>{day.role}</span>
                      <em className="num">{exs.length} 个动作{day.cardioMin ? ` · 有氧 ${day.cardioMin} 分钟` : ''}</em>
                    </div>
                    <ul className="pb-day-list">
                      {pickedHere.map((ex) => (<li key={ex.id}>
                          <span>{ex.name}</span>
                          <em className="pick">你选</em>
                        </li>))}
                      {filledHere.map((ex) => (<li key={ex.id}>
                          <span>{ex.name}</span>
                          <em>补</em>
                        </li>))}
                      {!exs.length ? <li className="pb-day-empty">这天没有排到动作。</li> : null}
                    </ul>
                    {day.substitutions?.length ? (<p className="pb-day-note">{day.substitutions.join('；')}</p>) : null}
                  </section>);
              })}
            </div>

            {preview.mode?.unplaced?.length ? (<section className="pb-unplaced">
                <b>这几个没排进去</b>
                <ul>
                  {preview.mode.unplaced.map((u) => (<li key={u.id}>
                      <span>{u.name}</span>
                      <small>{u.reason}</small>
                    </li>))}
                </ul>
              </section>) : null}

            <p className="pb-tip">保存后从这一周起，以后每周都按这个方式和这些动作排；今天已经记过组的表不动，历史记录都保留。</p>
          </>) : null}
      </main>

      <div className="pb-foot">
        <div className="pb-foot-count">
          <b className="num">{selectedIds.length}</b> 个动作
          {selectedIds.length ? (<button type="button" onClick={() => setPicks([])}>清空</button>) : null}
        </div>
        <button type="button" className="pb-next" onClick={next}>
          {step < 3 ? '下一步' : '以后都这样练'}
        </button>
      </div>

      <ConfirmDialog
        open={confirmMethod}
        title="换训练方式？"
        desc={`以后每周都按「${methodName(method)}」练，不再按「${methodName(profile.method)}」。今天已记的组不动，历史记录保留。`}
        confirmLabel="以后都这样练"
        cancelLabel="取消"
        tone="warning"
        onCancel={() => setConfirmMethod(false)}
        onConfirm={() => {
          setConfirmMethod(false);
          onApply?.(method, picks);
        }}
      />
    </div>);
}
