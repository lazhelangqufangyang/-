import { useMemo } from 'react';
import { AlertTriangle, Dumbbell, Trash2 } from 'lucide-react';
import BottomSheet from './profile/BottomSheet';
import { byId } from '../engine/exercises.js';
import { exerciseImage } from '../engine/exercise-images.js';
import './exercise-detail.css';

function textOf(value) {
    if (value == null)
        return '';
    if (typeof value === 'string')
        return value;
    if (Array.isArray(value))
        return value.map(textOf).filter(Boolean).join('；');
    if (typeof value === 'object')
        return Object.values(value).map(textOf).filter(Boolean).join('；');
    return String(value);
}

function weightText(unit, weightKg) {
    if (weightKg == null)
        return unit === '无' ? '自重' : '未定';
    if (unit === '无')
        return '自重';
    return `${weightKg} ${unit === 'lb' ? 'lb' : 'kg'}`;
}

export default function ExerciseDetailSheet({ open, card, date, logs = [], onClose, onRemove }) {
    const ex = card?.exId ? byId(card.exId) : null;
    const plan = useMemo(() => {
        if (!card)
            return [];
        if (card.group?.slots?.length) {
            const rows = [];
            for (const slot of card.group.slots) {
                slot.setPlan.forEach((p, i) => rows.push({
                    key: `${slot.id}-${i}`,
                    set: rows.length + 1,
                    reps: p.reps,
                    weightKg: p.weightKg,
                    kind: slot.kind,
                    unit: slot.unit
                }));
            }
            return rows;
        }
        const sets = Number(ex?.sets) || 0;
        return Array.from({ length: sets }, (_, i) => ({
            key: `default-${i}`,
            set: i + 1,
            reps: ex?.reps ?? null,
            weightKg: null,
            kind: 'main',
            unit: ex?.unit ?? 'kg'
        }));
    }, [card, ex]);

    const recent = useMemo(() => {
        if (!card?.exId)
            return [];
        return logs
            .filter((l) => l.exId === card.exId && l.date === date)
            .sort((a, b) => String(b.ts ?? '').localeCompare(String(a.ts ?? '')))
            .slice(0, 6);
    }, [logs, card, date]);

    return (<BottomSheet open={open} onClose={onClose} title="动作详情" subtitle={`${date} · 计划与最近记录`}>
      <div className="action-detail">
        {ex?.id ? (<img className="ad-hero" src={exerciseImage(ex.id)} alt={ex.name} loading="lazy" decoding="async"/>) : null}
        <div className="ad-head">
          <span className="ad-area">{card?.area || '训练'}</span>
          <div>
            <h3>{card?.name || ex?.name || '动作'}</h3>
            <p>{ex?.muscles?.join(' · ') || card?.muscles?.join(' · ') || '自选动作'}{textOf(ex?.equipment) ? ` · ${textOf(ex.equipment)}` : ''}</p>
          </div>
        </div>

        <div className="ad-stat">
          <span>计划</span>
          <b className="num">{plan.length || card?.sets || '—'}</b>
          <span>组 ×</span>
          <b className="num">{card?.reps ?? ex?.reps ?? '—'}</b>
          <span>次</span>
        </div>

        <section className="ad-section">
          <h4><Dumbbell size={14}/>这天的组</h4>
          {plan.length ? (<ul className="ad-plan">
              {plan.map((p) => (<li key={p.key}>
                <span className="ad-set num">第 {p.set} 组</span>
                <span className="num">{p.reps ?? '—'} 次</span>
                <span className="ad-load num">{weightText(p.unit, p.weightKg)}</span>
                {p.kind === 'ramp' ? <span className="ad-tag">递增</span> : null}
              </li>))}
            </ul>) : <p className="ad-muted">这天还没有具体组数；调整动作后会按动作库默认组数排。</p>}
        </section>

        <section className="ad-section">
          <h4>最近记录</h4>
          {recent.length ? (<ul className="ad-logs">
              {recent.map((l) => (<li key={l.id}>
                <span className="num">{l.reps ?? '—'} 次</span>
                <span className="num">{l.weightKg == null ? '自重' : `${l.weightKg} kg`}</span>
                <span className="ad-muted">RPE {l.rpe ?? '—'}</span>
              </li>))}
            </ul>) : <p className="ad-muted">这天还没记过这个动作的组。</p>}
        </section>

        {textOf(ex?.form) ? (<section className="ad-section">
            <h4>动作要点</h4>
            <p className="ad-copy">{textOf(ex.form)}</p>
          </section>) : null}

        {textOf(ex?.caution) ? (<section className="ad-section ad-warn">
            <h4><AlertTriangle size={14}/>注意</h4>
            <p className="ad-copy">{textOf(ex.caution)}</p>
          </section>) : null}

        <div className="ad-actions">
          <button type="button" className="ad-delete" onClick={() => onRemove?.(card)}>
            <Trash2 size={15}/>
            从这天永久删掉
          </button>
          <button type="button" className="ad-close" onClick={onClose}>关闭</button>
        </div>
      </div>
    </BottomSheet>);
}
