import { useEffect, useRef, useState } from 'react';
import { Camera, Loader2 } from 'lucide-react';
import BottomSheet from './profile/BottomSheet';
import { compressMealPhoto } from '../coach/image.js';
import { photoErrorText, recognizeMeal } from '../coach/vision.js';
import './diet-log.css';

/** 表单能填的上限，跟后端夹数保持同一量级；热量必填，其余可空 */
const LIMIT = {
    kcal: 6000,
    proteinG: 600,
    carbsG: 900,
    fatG: 400,
    sugarG: 400,
    sodiumMg: 8000,
    fiberG: 200
};
const EMPTY = { kcal: '', proteinG: '', carbsG: '', fatG: '', sugarG: '', sodiumMg: '', fiberG: '' };
const SLOTS = [
    { key: 'breakfast', label: '早餐' },
    { key: 'lunch', label: '午餐' },
    { key: 'dinner', label: '晚餐' },
    { key: 'snack', label: '加餐' }
];
const QUICK_KCAL = [400, 600, 800, 1000];

/** 按现在几点钟猜默认餐次：早上早餐、中午午餐、晚上晚餐、太晚算加餐 */
function slotOfNow() {
    const h = new Date().getHours();
    if (h < 10)
        return 'breakfast';
    if (h < 15)
        return 'lunch';
    if (h < 21)
        return 'dinner';
    return 'snack';
}

const readNum = (raw, max, allowZero) => {
    const text = String(raw ?? '').trim();
    if (text === '')
        return null;
    const v = Number(text);
    if (!Number.isFinite(v) || v < 0 || (!allowZero && v === 0))
        return null;
    return Math.min(max, Math.round(v * 10) / 10);
};

/**
 * 「记录今天」：只填数字，不问吃了什么。
 * 第一次用的是热度数字（kcal 必填），蛋白 / 碳水 / 脂肪常显，糖钠纤维收在「更多」里。
 * 拍照识别出来的数值直接填进这几格，用户改完再保存。
 */
export default function DietLogSheet({ open, today, remaining, prefill, onClose, onSave }) {
    const [slot, setSlot] = useState(slotOfNow);
    const [nums, setNums] = useState(EMPTY);
    const [dish, setDish] = useState('');
    const [more, setMore] = useState(false);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState('');
    const [err, setErr] = useState('');
    const fileRef = useRef(null);
    const kcalRef = useRef(null);

    // 每次打开都是一张干净的表；餐次按当下时间重猜
    useEffect(() => {
        if (!open)
            return;
        setSlot(slotOfNow());
        if (prefill) {
            setNums({
                kcal: String(prefill.kcal ?? ''),
                proteinG: prefill.proteinG != null ? String(prefill.proteinG) : '',
                carbsG: prefill.carbsG != null ? String(prefill.carbsG) : '',
                fatG: prefill.fatG != null ? String(prefill.fatG) : '',
                sugarG: prefill.sugarG != null ? String(prefill.sugarG) : '',
                sodiumMg: prefill.sodiumMg != null ? String(prefill.sodiumMg) : '',
                fiberG: prefill.fiberG != null ? String(prefill.fiberG) : ''
            });
            setDish(prefill.label ?? '');
        } else {
            setNums(EMPTY);
            setDish('');
        }
        setMore(false);
        setBusy(false);
        setMsg('');
        setErr('');
        const t = setTimeout(() => kcalRef.current?.focus(), 260);
        return () => clearTimeout(t);
    }, [open, prefill]);

    const kcal = readNum(nums.kcal, LIMIT.kcal, false);
    const canSave = kcal != null;

    const set = (key) => (e) => {
        setNums((cur) => ({ ...cur, [key]: e.target.value }));
        if (err)
            setErr('');
    };

    const onPickPhoto = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file)
            return;
        setErr('');
        setMsg('');
        setBusy(true);
        try {
            const dataUrl = await compressMealPhoto(file);
            const res = await recognizeMeal(dataUrl);
            const meal = res?.meal;
            if (!meal?.items?.length) {
                setErr(meal?.question || '这张图没看清，换一张光线更好的、把餐盘拍全。');
                return;
            }
            const low = Number(meal.total_kcal_low) || 0;
            const high = Number(meal.total_kcal_high) || 0;
            const mid = low && high ? Math.round((low + high) / 2) : 0;
            const pick = (key) => {
                const sum = (meal.items ?? []).reduce((n, item) => n + (Number(item[key]) || 0), 0);
                return sum > 0 ? String(Math.round(sum)) : '';
            };
            setNums((cur) => ({
                ...cur,
                kcal: mid > 0 ? String(mid) : cur.kcal,
                proteinG: pick('protein_g') || cur.proteinG,
                carbsG: pick('carbs_g') || cur.carbsG,
                fatG: pick('fat_g') || cur.fatG
            }));
            setDish(meal.dish ? String(meal.dish).slice(0, 40) : '');
            setMsg(`看照片是${meal.dish ? ` ${meal.dish}` : '这一餐'}，约 ${low || '?'}–${high || '?'} kcal。数字已填好，可以再改。`);
        }
        catch (e) {
            setErr(photoErrorText(e));
        }
        finally {
            setBusy(false);
        }
    };

    const save = () => {
        if (!canSave) {
            setErr('先填一个大概的热量，比如 600');
            kcalRef.current?.focus();
            return;
        }
        onSave?.({
            slot,
            kcal,
            proteinG: readNum(nums.proteinG, LIMIT.proteinG, true),
            carbsG: readNum(nums.carbsG, LIMIT.carbsG, true),
            fatG: readNum(nums.fatG, LIMIT.fatG, true),
            sugarG: readNum(nums.sugarG, LIMIT.sugarG, true),
            sodiumMg: readNum(nums.sodiumMg, LIMIT.sodiumMg, true),
            fiberG: readNum(nums.fiberG, LIMIT.fiberG, true),
            note: dish
        });
    };

    return (<BottomSheet open={open} onClose={onClose} title="记录今天" subtitle={`${SLOTS.find((s) => s.key === slot)?.label ?? ''} · 只填数字，不用写吃了什么`}>
      <div className="dl">
        <div className="dl-photo">
          <button type="button" className="dl-photo-btn" onClick={() => fileRef.current?.click()} disabled={busy}>
            <span className="dl-photo-ico" aria-hidden="true">
              {busy ? <Loader2 size={15} className="dl-spin"/> : <Camera size={15}/>}
            </span>
            <span className="dl-photo-copy">
              <b>{busy ? '正在看这张照片…' : '拍照估热量'}<em>PRO</em></b>
              <small>{busy ? '识别完会把数字填到下面' : '拍一餐，热量和三大营养素自动填好'}</small>
            </span>
          </button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPickPhoto}/>
          {msg ? <p className="dl-photo-msg">{msg}</p> : null}
        </div>

        <div className="dl-slots" role="group" aria-label="这是哪一餐">
          {SLOTS.map((s) => (<button key={s.key} type="button" className={`dl-slot${slot === s.key ? ' on' : ''}`} aria-pressed={slot === s.key} onClick={() => setSlot(s.key)}>
              {s.label}
            </button>))}
        </div>

        <label className="dl-kcal">
          <span className="dl-kcal-label">热量</span>
          <span className="dl-kcal-box">
            <input ref={kcalRef} className="dl-kcal-input num" type="number" inputMode="numeric" min={0} max={LIMIT.kcal} placeholder="620" value={nums.kcal} onChange={set('kcal')} aria-label="热量 kcal"/>
            <span className="dl-kcal-unit">kcal</span>
          </span>
        </label>
        <div className="dl-quick">
          {QUICK_KCAL.map((v) => (<button key={v} type="button" className={`dl-quick-btn${nums.kcal === String(v) ? ' on' : ''}`} onClick={() => setNums((cur) => ({ ...cur, kcal: String(v) }))}>
              ≈{v}
            </button>))}
        </div>
        {remaining != null && kcal != null ? (<p className="dl-remaining">
            {kcal > remaining
                ? `这一笔记完会超出今天 ${(kcal - remaining).toLocaleString('zh-CN')} kcal`
                : `记完今天还剩 ${(remaining - kcal).toLocaleString('zh-CN')} kcal`}
          </p>) : null}

        <div className="dl-macros">
          {[
            ['proteinG', '蛋白质', 'g'],
            ['carbsG', '碳水', 'g'],
            ['fatG', '脂肪', 'g']
          ].map(([key, label, unit]) => (<label className="dl-macro" key={key}>
              <span className="dl-macro-label">{label}</span>
              <span className="dl-macro-box">
                <input className="num" type="number" inputMode="decimal" min={0} max={LIMIT[key]} placeholder="—" value={nums[key]} onChange={set(key)} aria-label={`${label} ${unit}`}/>
                <span className="dl-macro-unit">{unit}</span>
              </span>
            </label>))}
        </div>

        <details className="dl-more" open={more} onToggle={(e) => setMore(e.currentTarget.open)}>
          <summary>
            <span>糖 / 钠 / 纤维（可空）</span>
            <span className="dl-more-caret" aria-hidden="true">{more ? '▴' : '▾'}</span>
          </summary>
          <div className="dl-macros">
            {[
              ['sugarG', '糖', 'g'],
              ['sodiumMg', '钠', 'mg'],
              ['fiberG', '纤维', 'g']
            ].map(([key, label, unit]) => (<label className="dl-macro" key={key}>
                <span className="dl-macro-label">{label}</span>
                <span className="dl-macro-box">
                  <input className="num" type="number" inputMode="decimal" min={0} max={LIMIT[key]} placeholder="—" value={nums[key]} onChange={set(key)} aria-label={`${label} ${unit}`}/>
                  <span className="dl-macro-unit">{unit}</span>
                </span>
              </label>))}
          </div>
        </details>

        {err ? <p className="dl-err">{err}</p> : null}
        {dish && !msg ? <p className="dl-dish">这一笔会记成「{dish}」</p> : null}

        <div className="dl-actions">
          <button type="button" className="dl-cancel" onClick={onClose}>取消</button>
          {/* 不禁用：点了没填就直接说「先填热量」，比一个灰按钮更清楚 */}
          <button type="button" className={`dl-save${canSave ? '' : ' idle'}`} onClick={save}>
            记进今天{kcal != null ? ` · ${kcal.toLocaleString('zh-CN')} kcal` : ''}
          </button>
        </div>
      </div>
    </BottomSheet>);
}
