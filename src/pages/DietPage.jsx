import { useMemo, useState } from 'react';
import { Camera, ChevronDown, ChevronRight, Plus, Search, Trash2, UtensilsCrossed } from 'lucide-react';
import { MEAL_LABELS } from '../types.js';
import { addDaysIso, todayIso, uid } from '../engine/time.js';
import { buildDays, dietTargets, macroTargets, rangeDiet } from '../engine/diet.js';
import { FOOD_HINTS, searchFoods } from '../engine/foodHints.js';
import { MICRO_NUTRIENTS, microTargets } from '../engine/foodMicro.js';
import '../styles/diet-hero.css';

const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
const FOOD_QUICK = ['鸡蛋', '鸡胸肉', '米饭', '牛奶', '香蕉', '燕麦'];
const COACH_PHOTO_ASK = encodeURIComponent('帮我拍照识别这餐的热量和三大营养素，并记录到今天的饮食里');

function PctRing({ value, target }) {
    const size = 76;
    const stroke = 7;
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const pct = target && target > 0 ? Math.min(100, Math.round((Math.max(0, value) / target) * 100)) : 0;
    const offset = c * (1 - pct / 100);
    const over = target > 0 && value > target;
    return (
      <div className="dh-ring" aria-label={`热量完成 ${pct}%`}>
        <svg width={size} height={size}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(23,21,18,0.1)" strokeWidth={stroke} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={over ? '#c85a32' : '#234739'}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </svg>
        <div className="dh-ring-text">
          <b className="num">{pct}</b>
          <small>%</small>
        </div>
      </div>
    );
}

function MacroBar({ label, value, target }) {
    const val = Math.round(Number(value) || 0);
    const isRange = Array.isArray(target) && target.length === 2 && Number.isFinite(target[0]) && Number.isFinite(target[1]);
    const low = isRange ? Math.round(target[0]) : null;
    const high = isRange ? Math.round(target[1]) : null;
    const mid = isRange ? (low + high) / 2 : (typeof target === 'number' && Number.isFinite(target) ? Math.round(target) : null);
    const pct = mid && mid > 0 ? Math.min(100, Math.max(0, (val / mid) * 100)) : 0;
    const over = isRange ? val > high : (mid != null && val > mid);
    return (
      <div className="dh-macro">
        <div className="dh-macro-head">
          <span>{label}</span>
          <span className="dh-macro-num">
            <b>{val}</b>
            {isRange ? <em> / {low}–{high} g</em> : mid != null ? <em> / {mid} g</em> : <em> g</em>}
          </span>
        </div>
        <div className="dh-track">
          <div className={`dh-fill${over ? ' over' : ''}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
    );
}

export default function DietPage({ profile, meals = [], activities = [], setLogs = [], sub = '', onGo, onAdd, onRemove, onGoProfile }) {
    const today = todayIso();
    const view = ['today', 'food', 'week', 'history'].includes(sub) ? sub : 'today';
    const targets = useMemo(() => dietTargets(profile), [profile]);
    const macros = useMemo(() => macroTargets(targets), [targets]);
    const microTarget = useMemo(() => microTargets(profile), [profile]);
    const days = useMemo(() => buildDays(meals), [meals]);

    const todayEntry = days.find((d) => d.date === today) ?? null;
    const todayMeals = todayEntry?.meals ?? [];
    const week = rangeDiet(days, addDaysIso(today, -6), today);

    const [showMeals, setShowMeals] = useState(true);
    const [showManual, setShowManual] = useState(false);
    const [slot, setSlot] = useState('lunch');
    const [mealName, setMealName] = useState('');
    const [mealKcal, setMealKcal] = useState('');
    const [mealProtein, setMealProtein] = useState('');
    const [foodQuery, setFoodQuery] = useState('');

    const eatenKcal = Math.round(todayEntry?.kcal ?? 0);
    const targetKcal = targets?.target ?? 0;
    const sugarMax = macros?.sugarMax ?? null;
    const sodiumMax = macros?.sodiumMax ?? null;
    const leftKcal = targetKcal > 0 ? targetKcal - eatenKcal : 0;
    const sugarVal = Math.round(todayEntry?.sugarG ?? 0);
    const sodiumVal = Math.round(todayEntry?.sodiumMg ?? 0);

    const matchedFoods = useMemo(() => {
        const q = foodQuery.trim();
        if (!q) return FOOD_HINTS.slice(0, 8);
        return searchFoods(q).slice(0, 12);
    }, [foodQuery]);

    const handlePhotoLog = () => {
        onGo?.(`#/coach?ask=${COACH_PHOTO_ASK}`);
    };

    const handleManualSubmit = (e) => {
        e.preventDefault();
        const kcal = Number(mealKcal);
        if (!Number.isFinite(kcal) || kcal <= 0) return;
        onAdd?.({
            id: uid(),
            date: today,
            slot,
            name: mealName.trim() || MEAL_LABELS[slot] || '一餐',
            kcal: Math.round(kcal),
            proteinG: Number(mealProtein) || 0,
            carbsG: 0,
            fatG: 0
        });
        setMealName('');
        setMealKcal('');
        setMealProtein('');
        setShowManual(false);
    };

    if (view === 'history') {
        const past = days.filter((d) => d.date !== today);
        return (
          <div className="diet-page">
            <div className="diet-head">
              <h1>饮食历史</h1>
              <button type="button" className="diet-head-link" onClick={() => onGo?.('#/diet')}>
                返回今日 <ChevronRight size={14} />
              </button>
            </div>
            <div className="diet-list-card">
              {past.length ? past.map((d) => (
                <div className="diet-hist-row" key={d.date}>
                  <div>
                    <b className="num">{d.date}</b>
                    <small>{d.meals.length} 笔记录</small>
                  </div>
                  <div className="diet-hist-kcal num">
                    <b>{Math.round(d.kcal ?? 0)}</b> kcal
                  </div>
                </div>
              )) : <p className="diet-empty-tip">暂无历史饮食记录</p>}
            </div>
          </div>
        );
    }

    return (
      <div className="diet-page">
        <div className="diet-head">
          <h1>饮食</h1>
          <button type="button" className="diet-head-link" onClick={() => onGo?.('#/diet/history')}>
            历史记录 <ChevronRight size={14} />
          </button>
        </div>

        {/* 精简版深松绿 + 香槟金饮食总览卡 */}
        <section className="diet-hero" aria-label="今日饮食总览">
          <div className="dh-head">
            <span className="dh-date num">今天 · {today.slice(5)}</span>
            <button type="button" className="dh-add-btn" onClick={handlePhotoLog}>
              <Camera size={14} strokeWidth={2.2} aria-hidden="true" />
              拍照记餐
            </button>
          </div>

          <div className="dh-main">
            <div className="dh-kcal">
              <div className="dh-kcal-num">
                <b className="num">{eatenKcal.toLocaleString('zh-CN')}</b>
                <span>{targetKcal > 0 ? `/ ${targetKcal.toLocaleString('zh-CN')} kcal` : 'kcal'}</span>
              </div>
              {targetKcal > 0 ? (
                <div className="dh-goal-note">
                  {leftKcal >= 0 ? `还差 ${leftKcal.toLocaleString('zh-CN')} kcal` : `超出 ${Math.abs(leftKcal).toLocaleString('zh-CN')} kcal`}
                </div>
              ) : (
                <button type="button" className="dh-goal-link" onClick={onGoProfile}>
                  {targets?.basis || '补全身体档案以计算目标热量'} →
                </button>
              )}
            </div>
            <PctRing value={eatenKcal} target={targetKcal} />
          </div>

          {(() => {
            const todayActs = (activities || []).filter((a) => a.date === today);
            const todaySetsCount = (setLogs || []).filter((s) => s.date === today).length;
            if (!todayActs.length && todaySetsCount === 0) return null;
            const actSummary = todayActs.length
              ? todayActs.map((a) => `${a.name}${a.minutes ? ` ${a.minutes} 分钟` : ''}`).join('、')
              : '';
            const parts = [actSummary, todaySetsCount > 0 ? `力量 ${todaySetsCount} 组` : ''].filter(Boolean).join(' · ');
            return (
              <div style={{
                marginTop: 10,
                padding: '8px 11px',
                borderRadius: 12,
                background: 'rgba(35, 71, 57, 0.08)',
                border: '1px solid rgba(35, 71, 57, 0.14)',
                fontSize: 11.5,
                lineHeight: 1.45,
                color: '#234739',
                fontWeight: 600
              }}>
                今日已练：{parts} — 建议优先保证蛋白与适量恢复碳水（参考）
              </div>
            );
          })()}

          <div className="dh-macros">
            <MacroBar label="蛋白" value={todayEntry?.proteinG} target={targets?.protein} />
            <MacroBar label="碳水" value={todayEntry?.carbsG} target={macros?.carbs} />
            <MacroBar label="脂肪" value={todayEntry?.fatG} target={macros?.fat} />
          </div>

          <div className="dh-extra">
            <span className={`dh-chip${sugarMax != null && sugarVal > sugarMax ? ' over' : ''}`}>
              糖 <b className="num">{sugarVal}</b>{sugarMax != null ? ` / ${sugarMax}g` : 'g'}
            </span>
            <span className={`dh-chip${sodiumMax != null && sodiumVal > sodiumMax ? ' over' : ''}`}>
              钠 <b className="num">{sodiumVal}</b>{sodiumMax != null ? ` / ${sodiumMax}mg` : 'mg'}
            </span>
            <button type="button" className="dh-chip-btn" onClick={() => setShowManual((v) => !v)}>
              <Plus size={12} /> 手动记
            </button>
          </div>

          <details className="dh-micro">
            <summary>
              <span>微量元素</span>
              <span>{MICRO_NUTRIENTS.length} 项 · 点开看</span>
            </summary>
            <div className="dh-micro-rows">
              {MICRO_NUTRIENTS.map((n) => {
                  const val = Math.round(todayEntry?.micro?.[n.key] ?? 0);
                  const tgt = Math.round(microTarget?.[n.key] ?? 0);
                  const pct = tgt > 0 ? Math.min(100, (val / tgt) * 100) : 0;
                  return (
                    <div className="dh-micro-row" key={n.key}>
                      <span>{n.label}</span>
                      <div className="dh-track"><div className="dh-fill" style={{ width: `${pct}%` }} /></div>
                      <b className="num">{val}{tgt ? `/${tgt}` : ''}</b>
                    </div>
                  );
              })}
            </div>
          </details>

          <div className="dh-meals-head">
            <button type="button" className="dh-meals-toggle" onClick={() => setShowMeals((v) => !v)}>
              今天 {todayMeals.length} 笔
              <ChevronDown size={13} className={showMeals ? 'is-open' : ''} aria-hidden="true" />
            </button>
          </div>

          {showMeals ? (
            <div className="dh-meals">
              {todayMeals.length ? todayMeals.map((m) => (
                <div className="dh-meal-row" key={m.id}>
                  <div className="dh-meal-main">
                    <b>{MEAL_LABELS[m.slot] || m.name || '一餐'}</b>
                    <small>
                      蛋白 {Math.round(m.proteinG ?? 0)}g · 碳水 {Math.round(m.carbsG ?? 0)}g · 脂肪 {Math.round(m.fatG ?? 0)}g
                      {m.name && m.name !== MEAL_LABELS[m.slot] ? ` · ${m.name}` : ''}
                    </small>
                  </div>
                  <div className="dh-meal-right">
                    <span className="dh-meal-kcal num">{Math.round(m.kcal ?? 0)} kcal</span>
                    <button
                      type="button"
                      className="dh-meal-del"
                      aria-label="删除这一笔"
                      onClick={() => onRemove?.(m.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              )) : (
                <button type="button" className="dh-meals-empty" onClick={handlePhotoLog}>
                  <UtensilsCrossed size={15} />
                  还没有记录，点右上角「拍照记餐」交给教练识别
                </button>
              )}
            </div>
          ) : null}
        </section>

        {showManual ? (
          <form className="diet-manual-card" onSubmit={handleManualSubmit}>
            <div className="diet-manual-slots">
              {SLOTS.map((s) => (
                <button type="button" key={s} className={slot === s ? 'on' : ''} onClick={() => setSlot(s)}>
                  {MEAL_LABELS[s]}
                </button>
              ))}
            </div>
            <div className="diet-manual-fields">
              <input placeholder="吃了什么（如：鸡胸肉饭）" value={mealName} onChange={(e) => setMealName(e.target.value)} />
              <input type="number" inputMode="numeric" placeholder="热量 kcal *" value={mealKcal} onChange={(e) => setMealKcal(e.target.value)} required />
              <input type="number" inputMode="numeric" placeholder="蛋白 g" value={mealProtein} onChange={(e) => setMealProtein(e.target.value)} />
            </div>
            <div className="diet-manual-actions">
              <button type="button" className="dm-cancel" onClick={() => setShowManual(false)}>取消</button>
              <button type="submit" className="dm-save">保存</button>
            </div>
          </form>
        ) : null}

        {/* 下方轻量快捷区：搜索食物 + 本周均值 */}
        <section className="diet-search">
          <label className="diet-search-box">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              placeholder="查食物热量 / 蛋白（如：鸡胸肉、拿铁）"
              value={foodQuery}
              onChange={(e) => setFoodQuery(e.target.value)}
            />
          </label>
          <div className="diet-quick-chips">
            {FOOD_QUICK.map((f) => (
              <button type="button" key={f} onClick={() => setFoodQuery(f)}>{f}</button>
            ))}
          </div>
          {foodQuery.trim() ? (
            <div className="diet-food-results">
              {matchedFoods.map((f) => (
                <div className="diet-food-row" key={f.name}>
                  <b>{f.name}</b>
                  <span className="num">{f.kcal ?? '—'} kcal / {f.serving ?? '100g'}</span>
                </div>
              ))}
            </div>
          ) : null}
        </section>

        <section className="diet-week-summary">
          <div>
            <b>近 7 天平均</b>
            <small>{week?.days ?? 0} 天有记录{week?.kcalDays ? ` · ${week.kcalDays} 天进平均` : ''}</small>
          </div>
          <span className="num">{week?.avgKcal != null ? <><b>{Math.round(week.avgKcal)}</b> kcal / 天</> : <b>—</b>}</span>
        </section>
      </div>
    );
}
