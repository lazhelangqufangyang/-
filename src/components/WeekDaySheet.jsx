import { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import BottomSheet from './profile/BottomSheet';
import { AREA_CHOICES } from '../engine/areas.js';
import { EXERCISES, byId, fitsEquipment } from '../engine/exercises.js';
import { isHomeMode } from '../engine/load.js';
import { weekdayName } from '../engine/goals.js';
import { weekdayOf } from '../engine/time.js';
import { dayPlanForArea } from '../coach/plan.js';
import '../coach/coach.css';

function inferArea(day) {
    const text = `${day?.role ?? ''} ${day?.focus ?? ''}`;
    return AREA_CHOICES.find((area) => text.includes(area)) ?? '';
}

function mainOf(ids) {
    return ids.map(byId).find((ex) => ex && (ex.heavy || ex.kind === 'compound'))?.id ?? null;
}

export default function WeekDaySheet({ open, date, day, profile, favorites = [], initialIds = null, onAddExercises, onClose, onSave }) {
    const [area, setArea] = useState('');
    const [areaTouched, setAreaTouched] = useState(false);
    const [ids, setIds] = useState([]);
    const [rest, setRest] = useState(false);
    const [picker, setPicker] = useState(false);
    const [query, setQuery] = useState('');

    useEffect(() => {
        if (!open)
            return;
        setArea(inferArea(day));
        setAreaTouched(false);
        // 从动作库挑完回来时优先用挑好的那批，别再被这天的旧清单覆盖
        const seed = initialIds ?? (day?.exerciseIds ? [...day.exerciseIds] : []);
        setIds(seed);
        // 休息日原来会直接进「休息」态；但如果是挑完动作回来，得让动作区块露出来
        setRest(!day && !seed.length);
        setPicker(false);
        setQuery('');
    }, [open, date, day, initialIds]);

    const pool = useMemo(() => {
        const home = isHomeMode(profile);
        const q = query.trim();
        return EXERCISES
            .filter((ex) => fitsEquipment(ex, home))
            .filter((ex) => !q || ex.name.includes(q) || ex.muscles.some((m) => m.includes(q)))
            .filter((ex) => !ids.includes(ex.id))
            .slice(0, 24);
    }, [profile, query, ids]);

    const chooseArea = (next) => {
        setArea(next);
        setAreaTouched(true);
        setRest(false);
        const planned = dayPlanForArea(profile, next, favorites);
        if (planned)
            setIds(planned.exerciseIds ?? []);
    };

    const toggleRest = () => {
        if (!rest) {
            setRest(true);
            setArea('');
            setIds([]);
            return;
        }
        // 从「休息」切回来时，把原来那天的安排恢复出来，别让用户从空白重选
        setRest(false);
        setArea(inferArea(day));
        setIds(day?.exerciseIds ? [...day.exerciseIds] : []);
    };

    const save = () => {
        if (rest || !ids.length) {
            onSave(null);
            return;
        }
        // 没点部位就保存：沿用原来那天的 role / focus，不能把「腿+臀」这种组合日
        // 因为没动就被改成单部位
        const planned = area && areaTouched ? dayPlanForArea(profile, area, favorites) : null;
        onSave({
            ...(planned ?? day ?? {}),
            weekday: weekdayOf(date),
            role: planned?.role ?? day?.role ?? area ?? '自选',
            focus: planned?.focus ?? day?.focus ?? area ?? '自选',
            exerciseIds: ids,
            mainLiftId: mainOf(ids),
            cardioMin: planned?.cardioMin ?? day?.cardioMin ?? 0,
            substitutions: [],
            warmupMin: 0,
            mainMin: 0,
            cooldownMin: 0
        });
    };

    return (<BottomSheet open={open} onClose={onClose} title="编辑这一天" subtitle={`${weekdayName(weekdayOf(date))} · ${date}`}>
      <div className="day-edit">
        <div className="day-edit-block">
          <span className="day-edit-label">练什么</span>
          <div className="day-edit-areas">
            {AREA_CHOICES.map((a) => (<button type="button" key={a} className={area === a && !rest ? 'on' : ''} aria-pressed={area === a && !rest} onClick={() => chooseArea(a)}>
              {a}
            </button>))}
            <button type="button" className={`day-edit-rest${rest ? ' on' : ''}`} aria-pressed={rest} onClick={toggleRest}>
              休息
            </button>
          </div>
        </div>

        {/* 休息日也留着这一块：想改这天的动作，直接点「调整动作」去动作库增删 */}
        <div className="day-edit-block">
          <div className="day-edit-row">
            <span className="day-edit-label">动作 <b className="num">{ids.length}</b></span>
            <button type="button" className="day-edit-add" onClick={() => {
                // 去「动作库」那一页挑：那儿有搜索、部位分组、收藏和缩略图，
                // 比在这个小抽屉里滚一列名字好找。挑完自动回这儿继续保存。
                if (onAddExercises)
                    onAddExercises(date, ids);
                else
                    setPicker((v) => !v);
            }}>
              <Plus size={14}/>
              调整动作
            </button>
          </div>
          {ids.length ? (<ul className="day-edit-list">
            {ids.map((id) => {
                const ex = byId(id);
                if (!ex)
                    return null;
                return (<li key={id}>
                  <span>
                    <b>{ex.name}</b>
                    <small>{ex.muscles.slice(0, 2).join(' · ')} · {ex.sets} 组</small>
                  </span>
                  <button type="button" onClick={() => setIds((cur) => cur.filter((x) => x !== id))} aria-label={`去掉 ${ex.name}`}>
                    <Trash2 size={15}/>
                  </button>
                </li>);
            })}
          </ul>) : <p className="day-edit-empty">还没有动作，点「调整动作」或先选一个部位。</p>}

          {picker ? (<div className="day-edit-picker">
            <label className="day-edit-search">
              <Search size={15} aria-hidden="true"/>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜动作或肌肉" aria-label="搜索动作"/>
            </label>
            <div className="day-edit-pool">
              {pool.map((ex) => (<button type="button" key={ex.id} onClick={() => setIds((cur) => [...cur, ex.id])}>
                <b>{ex.name}</b>
                <small>{ex.muscles.slice(0, 2).join(' · ')} · {ex.sets} 组</small>
              </button>))}
              {!pool.length ? <p className="day-edit-empty">没有匹配的动作。</p> : null}
            </div>
          </div>) : null}
        </div>

        <div className="day-edit-actions">
          <button type="button" className="coach-cancel" onClick={onClose}>取消</button>
          <button type="button" className="coach-apply" onClick={save}>保存这天</button>
        </div>
      </div>
    </BottomSheet>);
}
