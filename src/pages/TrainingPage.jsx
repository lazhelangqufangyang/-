import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { BROWSE_AREAS, EXERCISES, byId, filterExercisesForProfile } from '../engine/exercises.js';
import { weekdayName } from '../engine/goals.js';
import { todayIso, weekdayOf } from '../engine/time.js';
import { mondayOf, weekDates } from '../engine/weekplan.js';
import RecoveryCard from '../components/RecoveryCard.jsx';
import WorkoutSummaryCard from '../components/WorkoutSummaryCard.jsx';
import ActionCardDeck from '../components/ActionCardDeck.jsx';
import ExerciseDetailSheet from '../components/ExerciseDetailSheet.jsx';
import '../training.css';
import '../components/training-action.css';

const AREA_SHORT = {
    chest: '胸',
    back: '背',
    shoulder: '肩',
    arm: '臂',
    leg: '腿',
    glute: '臀',
    core: '核',
    cardio: '氧'
};


const GOAL_REC_TITLE = {
    aesthetics: '健美塑形',
    lean: '减脂',
    strength: '提升力量',
    performance: '提升运动表现',
    rehab: '关节养护',
    fitness: '增强体适能'
};

function goalRecHeadline(profile) {
    const key = profile?.goal?.kindKey || profile?.goalKeys?.[0] || '';
    const label = GOAL_REC_TITLE[key] || profile?.goalWish?.trim();
    return label ? `想${label}，为您推荐` : '为您推荐的动作';
}

function areaOf(ex) {
    if (!ex) return '练';
    const key = BROWSE_AREAS.find((a) => a.test(ex))?.key ?? 'core';
    return AREA_SHORT[key] ?? '练';
}

function monthLabel(iso) {
    const [y, m] = String(iso).split('-');
    return `${y} 年 ${Number(m)} 月`;
}

function dayBadgeLabel(iso, today) {
    const d = Number(String(iso).slice(8));
    const wk = weekdayName(weekdayOf(iso));
    return iso === today ? `今天 ${d} 日 · ${wk}` : `${d} 日 · ${wk}`;
}

function roleShort(day) {
    if (!day) return '';
    const raw = String(day.role || day.focus || '').trim();
    if (!raw) return '训练';
    return raw.length > 3 ? raw.slice(0, 2) : raw;
}

function buildCardsFromSheet(sheet) {
    if (!sheet?.slots?.length) return [];
    const skipped = new Set(sheet.skipped ?? []);
    const visible = sheet.slots.filter((slot) => !skipped.has(slot.id) && slot.setPlan?.length > 0);
    const grouped = new Map();
    for (const slot of visible) {
        const key = slot.exId || slot.id;
        if (!grouped.has(key)) {
            grouped.set(key, {
                exId: slot.exId,
                name: slot.name,
                slots: []
            });
        }
        grouped.get(key).slots.push(slot);
    }
    const out = [];
    for (const [exId, entry] of grouped.entries()) {
        const ex = byId(exId);
        const totalSets = entry.slots.reduce((n, s) => n + (s.setPlan?.length ?? 0), 0);
        const firstPlan = entry.slots[0]?.setPlan?.[0];
        const done = entry.slots.every((s) => s.done);
        out.push({
            key: `slot-${exId}`,
            exId,
            slotIds: entry.slots.map((s) => s.id),
            area: areaOf(ex),
            name: ex?.name ?? entry.name ?? '动作',
            muscles: ex?.muscles ?? [],
            sets: totalSets || ex?.sets || '—',
            reps: firstPlan?.reps ?? ex?.reps ?? '—',
            done,
            group: { slots: entry.slots }
        });
    }
    return out;
}

function buildCardsFromIds(ids, prefix = 'id') {
    const out = [];
    const seen = new Set();
    for (const id of ids ?? []) {
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const ex = byId(id);
        if (!ex) continue;
        out.push({
            key: `${prefix}-${id}`,
            exId: id,
            slotIds: [],
            area: areaOf(ex),
            name: ex.name,
            muscles: ex.muscles ?? [],
            sets: ex.sets ?? '—',
            reps: ex.reps ?? '—',
            done: false
        });
    }
    return out;
}

function WeekStrip({ weekPlan, today, selected, onSelect }) {
    const dates = weekPlan ? weekDates(weekPlan.weekStart) : weekDates(mondayOf(today));
    const selectedIndex = Math.max(0, dates.indexOf(selected));

    return (
      <div className="week-strip-block">
        <div className="train-date-row">
          <span className="train-date-month">{monthLabel(selected)}</span>
          <span className="train-date-today num">{dayBadgeLabel(today, today)}</span>
        </div>

        <div className="week-strip-v2" role="tablist" aria-label="本周日期">
          {dates.map((date) => {
              const day = weekPlan?.days?.[date];
              const hasPlan = Boolean(day && (day.exerciseIds?.length || day.role || day.focus));
              const isToday = date === today;
              const isSelected = date === selected;
              const cls = [
                  'wd-pill',
                  isToday ? 'is-today' : '',
                  isSelected ? 'is-selected' : '',
                  hasPlan ? 'has-plan' : 'is-rest'
              ].filter(Boolean).join(' ');

              return (
                <button
                  key={date}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={cls}
                  onClick={() => onSelect(date)}
                >
                  <span className="wd-top-bar" aria-hidden="true" />
                  <span className="wd-name">{weekdayName(weekdayOf(date)).slice(1)}</span>
                  <span className="wd-num num">{Number(date.slice(8))}</span>
                  {hasPlan ? (
                    <span className="wd-role">{roleShort(day)}</span>
                  ) : (
                    <span className="wd-rest-ring" aria-label="休息日" />
                  )}
                </button>
              );
          })}
        </div>

        <div className="week-dot-track" aria-hidden="true">
          <span className="week-dot-line" />
          {dates.map((date, idx) => {
              const isSelected = idx === selectedIndex;
              const hasPlan = Boolean(weekPlan?.days?.[date]);
              return (
                <span
                  key={date}
                  className={`week-dot${isSelected ? ' is-selected' : hasPlan ? ' has-plan' : ''}`}
                />
              );
          })}
        </div>
      </div>
    );
}

export default function TrainingPage({
    profile,
    sheet,
    weekPlan,
    recovery,
    onSaveReadiness,
    onApplyRecovery,
    logs = [], activities = [],
    picked = [],
    onSkip,
    onRegenerateFramework,
    onStart,
    onStartDirect,
    onGoPlan,
    onGoSetup,
    onGoMoves,
    onTogglePick
}) {
    const today = todayIso();
    const [selected, setSelected] = useState(today);
    const [detailCard, setDetailCard] = useState(null);
    const [heroError, setHeroError] = useState(false);

    useEffect(() => {
        const dates = weekPlan ? weekDates(weekPlan.weekStart) : [];
        if (dates.length && !dates.includes(selected)) {
            setSelected(today);
        }
    }, [weekPlan, selected, today]);

    const isToday = selected === today;
    const selectedDay = weekPlan?.days?.[selected] ?? null;
    const planDaysCount = useMemo(() => {
        if (!weekPlan?.days) return 0;
        return Object.values(weekPlan.days).filter((d) => d && (d.exerciseIds?.length || d.role || d.focus)).length;
    }, [weekPlan]);

    const cards = useMemo(() => {
        if (isToday && sheet?.slots?.length) {
            const fromSheet = buildCardsFromSheet(sheet);
            if (fromSheet.length) return fromSheet;
        }
        if (selectedDay?.exerciseIds?.length) {
            return buildCardsFromIds(selectedDay.exerciseIds, `day-${selected}`);
        }
        if (isToday && picked?.length) {
            return buildCardsFromIds(picked, 'pick');
        }
        return [];
    }, [isToday, sheet, selectedDay, selected, picked]);

    const recommended = useMemo(() => {
        const pool = filterExercisesForProfile(EXERCISES, profile);
        return pool.slice(0, 6);
    }, [profile]);

    const moveCount = cards.length;
    const totalSets = useMemo(() => {
        return cards.reduce((sum, c) => sum + (Number(c.sets) || 0), 0);
    }, [cards]);

    const isFreeDay = isToday
        ? (!sheet?.slots?.length && !selectedDay?.exerciseIds?.length) || Boolean(sheet?.input?.free)
        : !selectedDay?.exerciseIds?.length;

    const heroEyebrow = isToday ? '今天' : weekdayName(weekdayOf(selected));
    const heroTitle = isFreeDay
        ? '自由训练'
        : (isToday ? (sheet?.focus || selectedDay?.focus || '今日训练') : (selectedDay?.focus || '计划训练'));
    const heroSubtitle = isFreeDay
        ? '不排计划，直接开始'
        : (selectedDay?.role ? `${selectedDay.role} · 按计划完成` : '按今日安排完成训练');

    const handleStart = () => {
        if (!isToday) {
            setSelected(today);
            return;
        }
        if (isToday && (sheet?.slots?.length || selectedDay?.exerciseIds?.length) && !isFreeDay) {
            onStart?.();
            return;
        }
        if (onStartDirect) {
            onStartDirect();
            return;
        }
        if (onStart) {
            onStart();
        } else if (profile?.goal) {
            onRegenerateFramework?.();
        } else {
            onGoSetup?.();
        }
    };

    const handleRemoveCard = (card) => {
        if (!card) return;
        if (card.slotIds?.length && onSkip) {
            card.slotIds.forEach((slotId) => onSkip(slotId));
            return;
        }
        if (card.exId && onTogglePick && picked.includes(card.exId)) {
            onTogglePick(card.exId);
            return;
        }
        setDetailCard(null);
        onGoPlan?.();
    };

    const handleAdjustActions = () => {
        if (planDaysCount > 0 && onGoPlan) {
            onGoPlan();
        } else if (onGoMoves) {
            onGoMoves();
        } else {
            onGoPlan?.();
        }
    };

    return (
      <div className="training-home theme-obsidian training-v2">
        <WeekStrip
          weekPlan={weekPlan}
          today={today}
          selected={selected}
          onSelect={setSelected}
        />

        <div className="train-section-head">
          <h2 className="train-section-title">
            周计划
            {planDaysCount > 0 ? <span> · 一周 {planDaysCount} 天</span> : <span> · 暂未排期</span>}
          </h2>
          <button type="button" className="section-link" onClick={onGoPlan}>
            调整
            <ChevronRight size={14} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <section className="free-compact" aria-label={heroTitle}>
          {!heroError ? (
            <img
              className="free-compact-hero"
              src="/images/helmet-card.jpg"
              alt=""
              aria-hidden="true"
              decoding="async"
              onError={() => setHeroError(true)}
            />
          ) : null}
          <div className="free-compact-veil" aria-hidden="true" />
          <div className="free-compact-copy">
            <span className="train-eyebrow">{heroEyebrow}</span>
            <b>{heroTitle}</b>
            <small>{heroSubtitle}</small>
            <div className="free-compact-meta">
              <span><em className="num">{moveCount}</em> 个动作</span>
              <i aria-hidden="true" />
              <span><em className="num">{totalSets}</em> 组</span>
            </div>
          </div>
          <button type="button" className="free-compact-start" onClick={handleStart}>
            <span>
              开始
              <small>{isToday ? '今天' : `${Number(selected.slice(8))}日`}</small>
            </span>
            <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </section>

        <ActionCardDeck
          cards={cards}
          onOpen={setDetailCard}
          onRemove={handleRemoveCard}
          onAdd={handleAdjustActions}
        />

        <div className="plan-recovery">
          <WorkoutSummaryCard logs={logs} activities={activities} profile={profile} weekPlan={weekPlan} sheet={sheet} />
          {recovery ? (
            <RecoveryCard
              advice={recovery}
              onSaveReadiness={onSaveReadiness}
              onApply={onApplyRecovery}
            />
          ) : null}
        </div>

        {recommended.length ? (
          <section className="goal-rec-section" aria-label="目标推荐动作">
            <div className="train-section-head">
              <h2 className="train-section-title">{goalRecHeadline(profile)}</h2>
              <button type="button" className="section-link" onClick={onGoMoves}>
                动作库
                <ChevronRight size={14} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </div>
            <div className="goal-rec-scroll">
              {recommended.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  className="goal-rec-card"
                  onClick={() => setDetailCard({
                      key: `rec-${ex.id}`,
                      exId: ex.id,
                      slotIds: [],
                      area: areaOf(ex),
                      name: ex.name,
                      muscles: ex.muscles ?? [],
                      sets: ex.sets ?? 3,
                      reps: ex.reps ?? 12,
                      done: false
                  })}
                >
                  <span className="goal-rec-area">{areaOf(ex)}</span>
                  <b className="goal-rec-name">{ex.name}</b>
                  <small className="goal-rec-meta">{(ex.muscles ?? []).slice(0, 2).join(' · ') || '推荐'}</small>
                  <span className="goal-rec-dose num">{ex.pattern === 'cardio' ? '按分钟做' : `${ex.sets ?? 3} × ${ex.reps ?? 12}`}</span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <ExerciseDetailSheet
          open={Boolean(detailCard)}
          card={detailCard}
          date={selected}
          logs={logs}
          onClose={() => setDetailCard(null)}
          onRemove={(card) => {
              setDetailCard(null);
              handleRemoveCard(card);
          }}
        />
      </div>
    );
}
