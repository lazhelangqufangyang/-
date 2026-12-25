import { useMemo } from 'react';
import { Award, Flame } from 'lucide-react';
import { byId } from '../engine/exercises.js';
import { todayIso } from '../engine/time.js';
import { mondayOf, weekDates } from '../engine/weekplan.js';
import './workout-summary.css';

/**
 * 破晓战报 & 本周进度弧：
 * 100% 基于真实 setLogs / weekPlan 计算，没有任何虚假数据。
 */
export default function WorkoutSummaryCard({ logs = [], activities = [], profile, weekPlan, sheet }) {
  const today = todayIso();

  const stats = useMemo(() => {
    const todayLogs = logs.filter((l) => l.date === today);
    const pastLogs = logs.filter((l) => l.date && l.date < today);

    // 本周已完成天数（同时计入力量逐组记录 setLogs 和篮球/跑步等运动记录 activityLogs）
    const weekSet = new Set(weekDates(mondayOf(today)));
    const doneDaysSet = new Set([
      ...logs.filter((l) => weekSet.has(l.date)).map((l) => l.date),
      ...activities.filter((a) => weekSet.has(a.date)).map((a) => a.date)
    ]);
    const todayActs = activities.filter((a) => a.date === today);
    // weekPlan.days 是按日期分组的对象；只有还没有周计划时才回退到档案里的可练天数。
    const weekDays = weekPlan?.days
      ? (Array.isArray(weekPlan.days) ? weekPlan.days : Object.values(weekPlan.days))
      : null;
    const plannedDays = weekDays
      ? weekDays.filter((d) => d && !d.rest).length
      : (Array.isArray(profile?.weekdays) ? profile.weekdays.length : 0);

    // 今日容量与组数
    const sets = todayLogs.length;
    const tonnage = Math.round(
      todayLogs.reduce((sum, l) => sum + (Number(l.weightKg) || 0) * (Number(l.reps) || 0), 0)
    );

    // PR 判定：仅与历史真实记录（date < today）比较最大重量或最大次数
    const pastBest = new Map();
    for (const l of pastLogs) {
      if (!l.exId) continue;
      const w = Number(l.weightKg) || 0;
      const r = Number(l.reps) || 0;
      const prev = pastBest.get(l.exId) || { w: 0, r: 0 };
      if (w > prev.w || (w === prev.w && r > prev.r)) {
        pastBest.set(l.exId, { w, r });
      }
    }

    const prIds = new Set();
    for (const l of todayLogs) {
      if (!l.exId || !pastBest.has(l.exId)) continue;
      const w = Number(l.weightKg) || 0;
      const r = Number(l.reps) || 0;
      const prev = pastBest.get(l.exId);
      if ((w > 0 && w > prev.w) || (w === prev.w && r > prev.r)) {
        prIds.add(l.exId);
      }
    }
    const prNames = [...prIds].slice(0, 3).map((id) => byId(id)?.name || id);

    return {
      doneDays: doneDaysSet.size,
      plannedDays,
      sets,
      tonnage,
      prNames,
      todayActs,
      focus: sheet?.focus || ''
    };
  }, [logs, activities, profile, weekPlan, sheet, today]);

  const pct = stats.plannedDays > 0
    ? Math.min(100, Math.round((stats.doneDays / stats.plannedDays) * 100))
    : stats.doneDays > 0 ? 100 : 0;
  const r = 18;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pct / 100);

  return (
    <section className="ws-card" aria-label="本周进度与今日战报">
      <div className="ws-ring-wrap">
        <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true">
          <circle cx="23" cy="23" r={r} fill="none" stroke="rgba(23,21,18,0.08)" strokeWidth="4.5" />
          <circle
            cx="23"
            cy="23"
            r={r}
            fill="none"
            stroke="#234739"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            transform="rotate(-90 23 23)"
          />
        </svg>
        <span className="ws-ring-num num">
          {stats.doneDays}{stats.plannedDays > 0 ? `/${stats.plannedDays}` : ''}
        </span>
      </div>

      <div className="ws-body">
        <div className="ws-title">
          <Flame size={14} className="ws-ico" aria-hidden="true" />
          <span>
            {stats.plannedDays > 0
              ? `本周已练 ${stats.doneDays} / ${stats.plannedDays} 天`
              : `本周已练 ${stats.doneDays} 天`}
          </span>
        </div>

        {stats.sets > 0 || stats.todayActs.length > 0 ? (
          <p className="ws-sub num">
            {stats.sets > 0 ? <>今日已完成 <b>{stats.sets}</b> 组{stats.tonnage > 0 ? ` · 总容量 ${stats.tonnage.toLocaleString('zh-CN')} kg` : ''}</> : null}
            {stats.sets > 0 && stats.todayActs.length > 0 ? ' · ' : ''}
            {stats.todayActs.length > 0 ? stats.todayActs.map((a) => `${a.name}${a.minutes ? ` ${a.minutes}m` : ''}`).join('、') : null}
          </p>
        ) : (
          <p className="ws-sub">
            {stats.focus ? `今日计划：${stats.focus}，记下一组或一条运动记录即可更新战报` : '记下一组训练或一条运动记录，这里会自动更新战报'}
          </p>
        )}

        {stats.prNames.length > 0 && (
          <div className="ws-pr-row">
            {stats.prNames.map((name) => (
              <span className="ws-pr-badge" key={name}>
                <Award size={11} strokeWidth={2.4} aria-hidden="true" />
                新 PR · {name}
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
