import { useMemo, useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import './coach-meal.css';

const CONFIDENCE = { low: '低置信', medium: '中等置信', high: '高置信' };
const SLOT_LABEL = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐', snack: '加餐' };

function mid(low, high) {
    return Math.max(0, Math.round((Number(low) + Number(high)) / 2));
}

function slotOfNow() {
    const h = new Date().getHours();
    return h < 10 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snack';
}

/** 克数改了，热量和三大营养素按同一比例走，不用再问一次模型 */
function scaled(row) {
    const base = mid(row.gramsLow, row.gramsHigh) || Number(row.grams) || 1;
    const grams = Number(row.grams);
    const ratio = Number.isFinite(grams) && grams > 0 ? grams / base : 1;
    return {
        kcalLow: Math.round(row.kcalLow * ratio),
        kcalHigh: Math.max(Math.round(row.kcalLow * ratio), Math.round(row.kcalHigh * ratio)),
        protein: Math.round(row.proteinG * ratio * 10) / 10,
        carbs: Math.round(row.carbsG * ratio * 10) / 10,
        fat: Math.round(row.fatG * ratio * 10) / 10
    };
}

/** 一句按数字来的点评：不评价身体，只给下一餐可执行的方向 */
function commentOf(totals) {
    const kcal = (totals.low + totals.high) / 2;
    const parts = [];
    if (totals.protein >= 30)
        parts.push('蛋白给得够');
    else if (totals.protein < 12)
        parts.push('蛋白偏少，下一餐补个蛋或一份肉');
    if (totals.fat >= 30)
        parts.push('油偏多，下一餐清淡点');
    if (totals.carbs >= 90)
        parts.push('碳水不少，放在训练前后更合适');
    if (kcal >= 800)
        parts.push('这一餐份量不小，后面两餐收着点');
    else if (kcal > 0 && kcal < 300)
        parts.push('热量偏轻，训练日可以再加一点主食');
    if (!parts.length)
        parts.push('三大营养素还算均衡，按这个吃就行');
    return `${parts.slice(0, 2).join('；')}。`;
}

/**
 * 拍照估算的结果卡：热量区间、三大营养素、逐项克数都能改，
 * 确认后才通过 onLog 写进饮食记录。
 */
export default function CoachMealCard({ meal, onLog, initialLogged = false }) {
    const items = useMemo(() => (Array.isArray(meal?.items) ? meal.items : []).map((item) => ({
        name: item.name || '食物',
        grams: String(mid(item.grams_low, item.grams_high)),
        gramsLow: item.grams_low,
        gramsHigh: item.grams_high,
        kcalLow: Number(item.kcal_low) || 0,
        kcalHigh: Number(item.kcal_high) || 0,
        proteinG: Number(item.protein_g) || 0,
        carbsG: Number(item.carbs_g) || 0,
        fatG: Number(item.fat_g) || 0
    })), [meal]);
    const [rows, setRows] = useState(items);
    const [slot] = useState(slotOfNow);
    const [logged, setLogged] = useState(Boolean(initialLogged));

    const totals = useMemo(() => rows.map(scaled).reduce((acc, row) => ({
        low: acc.low + row.kcalLow,
        high: acc.high + row.kcalHigh,
        protein: acc.protein + row.protein,
        carbs: acc.carbs + row.carbs,
        fat: acc.fat + row.fat
    }), { low: 0, high: 0, protein: 0, carbs: 0, fat: 0 }), [rows]);

    if (!meal || !items.length)
        return null;

    const confidence = CONFIDENCE[meal.confidence] ?? '低置信';
    const comment = commentOf(totals);
    const kcal = Math.round((totals.low + totals.high) / 2);
    const dish = meal.dish || rows.map((row) => row.name).join('、') || '这一餐';

    const log = () => {
        if (logged || !onLog)
            return;
        const assumptions = (meal.assumptions ?? []).slice(0, 3).join('；');
        onLog({
            name: dish,
            kcal,
            proteinG: Math.round(totals.protein),
            carbsG: Math.round(totals.carbs),
            fatG: Math.round(totals.fat),
            note: `拍照估算：${assumptions ? `${assumptions}；` : ''}油、酱和隐藏配料可能没算全。`,
            slot
        });
        setLogged(true);
    };

    return (<section className="coach-meal" aria-label="拍照估热量结果">
      <header className="coach-meal-head">
        <div className="coach-meal-title">
          <b>{dish}</b>
          <small>{confidence} · 按图中可见份量 · 克数可改</small>
        </div>
        <span className="coach-meal-total num">
          {totals.low}–{totals.high}
          <small>kcal</small>
        </span>
      </header>

      <ul className="coach-meal-items">
        {rows.map((row, i) => {
            const s = scaled(row);
            return (<li key={`${row.name}-${i}`}>
              <span className="coach-meal-name">{row.name}</span>
              <label className="coach-meal-grams">
                <span className="sr-only">{row.name}的克数</span>
                <input type="number" min="0" max="3000" inputMode="decimal" value={row.grams} aria-label={`${row.name}克数`} onChange={(e) => setRows((cur) => cur.map((x, j) => (j === i ? { ...x, grams: e.target.value } : x)))}/>
                <span>g</span>
              </label>
              <span className="coach-meal-kcal num">{s.kcalLow}–{s.kcalHigh}</span>
            </li>);
        })}
      </ul>

      <div className="coach-meal-macros num">
        <span><b>{Math.round(totals.protein)}</b>g 蛋白</span>
        <span><b>{Math.round(totals.carbs)}</b>g 碳水</span>
        <span><b>{Math.round(totals.fat)}</b>g 脂肪</span>
      </div>

      <p className="coach-meal-comment">
        <Sparkles size={13} aria-hidden="true"/>
        {comment}
      </p>

      {meal.needs_clarification && meal.question ? (<p className="coach-meal-question">
          {meal.question}
        </p>) : null}

      {meal.assumptions?.length ? (<ul className="coach-meal-assumptions">
          {meal.assumptions.slice(0, 4).map((line, i) => <li key={i}>{line}</li>)}
        </ul>) : null}

      <p className="coach-meal-caveat">
        估算，不是精确值；油、酱和隐藏配料可能没算全。份量不对就改上面的克数。
      </p>

      <div className="coach-meal-actions">
        <button type="button" className={`coach-meal-log${logged ? ' done' : ''}`} disabled={logged || !onLog} onClick={log}>
          {logged ? <Check size={14} aria-hidden="true"/> : null}
          {logged ? `已记入${SLOT_LABEL[slot]}` : '记入这一餐'}
        </button>
        <span className="coach-meal-slot">
          {logged ? '可在底部撤销' : `${SLOT_LABEL[slot]} · 约 ${kcal} kcal`}
        </span>
      </div>
    </section>);
}
