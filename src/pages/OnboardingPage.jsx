import { useEffect, useRef, useState } from 'react';
import {
    Activity, Bike, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, Dumbbell, Flame, Footprints,
    Gauge, HeartPulse, House, Leaf, Mars, Sparkles, Target, Trophy, Venus, Waves
} from 'lucide-react';
import { GOAL_OPTIONS, wishToGoal, wishToGoals } from '../engine/goals.js';
import { METHOD_LIST, defaultWeekdaysFor } from '../engine/splits.js';
import { PATH_LIST } from '../engine/paths.js';
import { SPORTS } from '../engine/sports.js';
import { buildFramework } from '../engine/week.js';
import { autoAvailability, goalLabelOf } from '../engine/availability.js';
import { goalFromWishViaAI, goalFromReferenceViaAI } from '../ai.js';
import Ruler from '../components/Ruler.jsx';

const STEPS = ['身体数据', '运动方式', '想练成什么样', '可运动时间'];
const HERO = [
    {
        title: '先认识一下你',
        sub: '性别、年龄到体脂都在这一屏。数据越贴近真实，计划越适合你。'
    },
    {
        title: '平时喜欢怎么运动？',
        sub: '选你愿意坚持的，可以多选。选「健身房」或「球类专项」会顺着多问一句。'
    },
    {
        title: '想练成什么样？',
        sub: '可以多选目标，也可以补一句自己的话。我会把它识别成能执行的训练目标。'
    },
    {
        title: '一周能拿出多少时间？',
        sub: '选你真实能坚持的。时间不同，计划的频率和每次时长都会跟着变。'
    }
];
const BALL_IDS = ['basketball', 'football', 'tennis', 'badminton', 'table-tennis', 'volleyball'];
const BALL_SPORTS = SPORTS.filter((s) => BALL_IDS.includes(s.id));
const DAY_OPTIONS = [1, 2, 3, 4, 5, 6];
const MINUTE_OPTIONS = [30, 45, 60, 90];
const DAY_HINTS = { 1: '先动起来', 2: '轻松起步', 3: '隔天练', 4: '节奏稳', 5: '高频进阶', 6: '几乎每天' };
const MINUTE_HINTS = { 30: '短时高效', 45: '刚刚好', 60: '从容一点', 90: '时间充足' };

const PATH_META = {
    gym: { Icon: Dumbbell, tone: '#2f5b47', tint: '#e3f0e8' },
    home: { Icon: House, tone: '#96653a', tint: '#f8eadb' },
    run: { Icon: Footprints, tone: '#3c6c80', tint: '#e1eff4' },
    sport: { Icon: Trophy, tone: '#9b662b', tint: '#f9edd6' },
    swim: { Icon: Waves, tone: '#346a93', tint: '#e1eef8' },
    taichi: { Icon: Leaf, tone: '#557557', tint: '#e8f1e1' },
    cycle: { Icon: Bike, tone: '#8a5a46', tint: '#f4e7df' }
};
const GOAL_META = {
    aesthetics: { Icon: Sparkles, tone: '#785a9b', tint: '#f0e9f8' },
    lean: { Icon: Flame, tone: '#ad603d', tint: '#fbe8dc' },
    strength: { Icon: Dumbbell, tone: '#2f5b47', tint: '#e3f0e8' },
    performance: { Icon: Gauge, tone: '#3e6b8a', tint: '#e1eef7' },
    rehab: { Icon: HeartPulse, tone: '#a65360', tint: '#f8e5e7' },
    fitness: { Icon: Activity, tone: '#5d7a39', tint: '#ebf1de' }
};

function num(v) {
    if (typeof v !== 'string' || v.trim() === '')
        return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

function toDraft(p) {
    return {
        sex: p.sex ?? '',
        age: p.age != null ? String(p.age) : '',
        height: p.heightCm != null ? String(p.heightCm) : '',
        weight: p.weightKg != null ? String(p.weightKg) : '',
        bodyfat: p.bodyFatPct != null ? String(p.bodyFatPct) : '',
        bodyfatUnknown: p.bodyFatPct == null,
        method: p.method ?? '',
        paths: Array.isArray(p.paths) ? [...p.paths] : (typeof p.path === 'string' && p.path ? [p.path] : []),
        sport: p.sport ?? '',
        wish: p.goalWish ?? '',
        weekdays: Array.isArray(p.weekdays) && p.weekdays.length ? [...p.weekdays] : null,
        minutes: p.sessionMinutes != null ? String(p.sessionMinutes) : ''
    };
}

/** 档案里的字段没动就原样带着走；只把这一轮引导编辑过的东西写回去。 */
function toProfile(d, base) {
    const paths = Array.isArray(d.paths) ? [...new Set(d.paths.filter((x) => typeof x === 'string'))] : [];
    return {
        ...base,
        sex: d.sex === 'male' || d.sex === 'female' ? d.sex : null,
        age: num(d.age),
        heightCm: num(d.height),
        weightKg: num(d.weight),
        bodyFatPct: d.bodyfatUnknown ? null : num(d.bodyfat),
        method: d.method || base.method || null,
        methodPicks: base.methodPicks ?? [],
        paths,
        sport: d.sport || base.sport || null,
        homeOnly: paths.includes('home') ? true : paths.includes('gym') ? false : base.homeOnly,
        goalWish: d.wish.trim(),
        goal: null,
        weekdays: Array.isArray(d.weekdays) && d.weekdays.length ? [...new Set(d.weekdays)].sort((a, b) => a - b) : null,
        sessionMinutes: num(d.minutes)
    };
}

/** 愿望里点了人名（想像某人那样）就把这个名字单独交给模型去查 */
function refOf(wish) {
    const m = /想像\s*(.{2,12}?)\s*(?:那样|那种|的样子)/.exec(wish ?? '');
    return m ? m[1].trim() : '';
}

/** 目标 → 默认训练方式：新引导里选了健身路径就会选方式；这里只给旧档案兜底。 */
function defaultMethodFor(kindKey) {
    return (kindKey === 'aesthetics' || kindKey === 'bulk') ? 'ppl' : 'full';
}

export default function Onboarding({ initial, settings, favorites = [], editing, onDone, onExit }) {
    const [step, setStep] = useState(1);
    const [d, setD] = useState(() => toDraft(initial));
    const [goal, setGoal] = useState(initial.goal ?? null);
    // 点选的目标可以多个：第一个选中的是主目标
    const [goalKeys, setGoalKeys] = useState(() => (Array.isArray(initial.goalKeys) && initial.goalKeys.length
        ? initial.goalKeys
        : (initial.goal?.kindKey ? [initial.goal.kindKey] : [])));
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState('');
    // 已经识别过的那句话；同一句话不重复请求。老档案有目标时沿用原结果。
    const [autoT, setAutoT] = useState(() => (initial.goal ? String(initial.goalWish ?? '').trim() : ''));
    const mainRef = useRef(null);
    const translateSeq = useRef(0);
    const wishRef = useRef((initial.goalWish ?? '').trim());
    wishRef.current = d.wish.trim();

    const set = (patch) => setD((x) => ({ ...x, ...patch }));
    const paths = d.paths ?? [];

    useEffect(() => {
        if (mainRef.current)
            mainRef.current.scrollTop = 0;
    }, [step]);

    const translate = async () => {
        const id = ++translateSeq.current;
        const wishNow = d.wish.trim();
        setBusy(true);
        setNote('');
        const p = toProfile(d, initial);
        const ref = refOf(p.goalWish);
        let g = null;
        if (settings.useAI && settings.apiKey) {
            try {
                g = ref ? await goalFromReferenceViaAI(settings, p, ref) : await goalFromWishViaAI(settings, p);
            }
            catch (e) {
                if (id !== translateSeq.current)
                    return null;
                const err = e;
                setNote(`这次没用上模型（${err.kind === 'noKey' ? '没填 Key' : err.detail || '接口不通'}），已改成按本机规则识别。`);
            }
        }
        if (id !== translateSeq.current)
            return null;
        if (!g)
            g = wishToGoal(p);
        setGoal(g);
        setAutoT(wishNow);
        setBusy(false);
        return g;
    };

    /** 停手就去识别没有点选目标的那句话；同一句只识别一次。 */
    useEffect(() => {
        if (step !== 3 || goalKeys.length || busy)
            return undefined;
        const wish = d.wish.trim();
        if (wish.length < 2 || wish === autoT)
            return undefined;
        const t = setTimeout(() => {
            if (wishRef.current !== wish)
                return;
            void translate();
        }, 700);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [step, d.wish, goalKeys.length, autoT, busy]);

    const changeWish = (value) => {
        translateSeq.current += 1;
        setBusy(false);
        setNote('');
        setGoalKeys([]);
        setGoal(null);
        setAutoT('');
        setD((x) => ({ ...x, wish: value }));
    };

    const toggleGoalKey = (key) => {
        translateSeq.current += 1;
        setBusy(false);
        setNote('');
        const next = goalKeys.includes(key) ? goalKeys.filter((k) => k !== key) : [...goalKeys, key];
        setGoalKeys(next);
        setGoal(next.length ? wishToGoals(toProfile(d, initial), next) : null);
        setAutoT('');
    };

    const togglePath = (id) => {
        const adding = !paths.includes(id);
        set({ paths: adding ? [...paths, id] : paths.filter((x) => x !== id) });
        // 勾了健身房 / 球类后，追问在选项列表下面：把新露出来的追问滑进视野，省得停在原地找不到。
        if (adding && (id === 'gym' || id === 'sport')) {
            window.setTimeout(() => {
                const follow = document.querySelector('.ob-follow');
                if (!follow)
                    return;
                const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
                follow.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
            }, 120);
        }
    };

    const chooseDays = (count) => {
        if (Array.isArray(d.weekdays) && d.weekdays.length === count)
            return;
        set({ weekdays: defaultWeekdaysFor(count) });
    };

    const bfNum = d.bodyfatUnknown ? null : num(d.bodyfat);
    const bodyOk = (d.sex === 'male' || d.sex === 'female')
        && num(d.age) !== null && num(d.height) !== null && num(d.weight) !== null
        && (d.bodyfatUnknown || (bfNum !== null && bfNum >= 5 && bfNum <= 50));
    const pathsOk = paths.length > 0
        && (!paths.includes('gym') || Boolean(d.method))
        && (!paths.includes('sport') || Boolean(d.sport));
    const wishNow = d.wish.trim();
    const goalOk = goalKeys.length > 0 || wishNow.length > 0;
    const timeOk = Array.isArray(d.weekdays) && d.weekdays.length > 0 && d.minutes !== '';
    const canNext = step === 1 ? bodyOk : step === 2 ? pathsOk : step === 3 ? (goalOk && !busy) : timeOk;

    let hint = '';
    if (step === 1) {
        const missing = [];
        if (d.sex !== 'male' && d.sex !== 'female')
            missing.push('性别');
        if (num(d.age) === null)
            missing.push('年龄');
        if (num(d.height) === null)
            missing.push('身高');
        if (num(d.weight) === null)
            missing.push('体重');
        if (!d.bodyfatUnknown && bfNum === null)
            missing.push('体脂');
        if (missing.length)
            hint = `还差：${missing.join('、')}，选好就能继续`;
        else if (!d.bodyfatUnknown && (bfNum < 5 || bfNum > 50))
            hint = '体脂大概在 5–50 之间，拿不准就选「不清楚」';
    }
    else if (step === 2) {
        if (!paths.length)
            hint = '至少选一种你愿意坚持的运动方式';
        else if (paths.includes('gym') && !d.method)
            hint = '再选一下健身房的训练分化';
        else if (paths.includes('sport') && !d.sport)
            hint = '再选你主要玩哪项球类';
    }
    else if (step === 3) {
        if (busy)
            hint = '正在理解你的这句话…';
        else if (!goalOk)
            hint = '选一个目标，或写一句你自己的想法';
    }
    else if (step === 4) {
        if (!d.weekdays?.length)
            hint = '选一下每周能练几天';
        else if (!d.minutes)
            hint = '选一下每次能练多久';
    }

    const goalForTime = goal ?? (goalKeys.length ? wishToGoals(toProfile(d, initial), goalKeys) : null);
    const auto = autoAvailability(toProfile(d, initial), goalForTime ?? { kindKey: 'unknown' });

    const goBack = () => {
        if (step <= 1)
            return;
        translateSeq.current += 1;
        setBusy(false);
        setStep(step - 1);
    };

    const finish = (useAutoTime) => {
        let p = toProfile(d, initial);
        const keys = [...goalKeys];
        let g = keys.length ? wishToGoals(p, keys) : (goal ?? wishToGoal(p));
        if (useAutoTime) {
            const best = autoAvailability(p, g);
            p = { ...p, weekdays: [...best.weekdays], sessionMinutes: best.sessionMinutes };
            // 时间确定后再用本机规则重算一遍，让 weeklyTargets 写的是实际的训练日与时长；AI 结果不动。
            if (!keys.length && g.source !== 'ai')
                g = wishToGoal(p);
            else if (keys.length)
                g = wishToGoals(p, keys);
        }
        if (!p.method && !editing && (p.paths ?? []).some((x) => x === 'gym' || x === 'home'))
            p.method = defaultMethodFor(g?.kindKey ?? 'unknown');
        const fw = buildFramework(p, g, undefined, favorites);
        if (useAutoTime) {
            fw.assumed = [
                `可运动时间选了跳过：已按最能达成「${goalLabelOf(g)}」目标的节奏，排成每周 ${p.weekdays.length} 天、每次 ${p.sessionMinutes} 分钟。想改到「我的档案」里可以重选`,
                ...(fw.assumed ?? [])
            ];
        }
        onDone({ ...p, goalKeys: keys, goal: g }, g, fw);
    };

    const goNext = async () => {
        if (!canNext)
            return;
        if (step === 1 || step === 2) {
            setStep(step + 1);
            return;
        }
        if (step === 3) {
            if (goalKeys.length) {
                setGoal(wishToGoals(toProfile(d, initial), goalKeys));
            }
            else {
                if (!wishNow)
                    return;
                if (!goal || autoT !== wishNow) {
                    const g = await translate();
                    if (!g)
                        return;
                }
            }
            setStep(4);
            return;
        }
        finish(false);
    };

    const copy = HERO[step - 1];
    const heroSub = step === 4 && goal
        ? `目标是「${goalLabelOf(goal)}」。选你真实能坚持的时间，计划才落得下去；没想好也可以跳过。`
        : copy.sub;
    const nextLabel = busy
        ? '正在理解…'
        : step === 4 ? (editing ? '保存并重排' : '生成我的计划') : '下一问';

    return (
      <div className={`ob-page${editing ? ' is-editing' : ''}`} data-step={step}>
        <div className="ob-shell">
          <header className="ob-head">
            <div className="ob-brand">
              <span className="ob-brand-mark" aria-hidden="true">破</span>
              <span className="ob-brand-name">破晓</span>
              <span className="ob-brand-sub">{editing ? '我的档案' : '训练顾问'}</span>
            </div>
            <div className="ob-head-right">
              {editing && onExit ? (
                <button type="button" className="ob-exit" onClick={onExit}>
                  返回设置
                </button>
              ) : null}
              <span className="ob-count num" aria-label={`第 ${step} 问，共 ${STEPS.length} 问`}>
                {String(step).padStart(2, '0')}<i> / {String(STEPS.length).padStart(2, '0')}</i>
              </span>
            </div>
          </header>

          <div className="ob-progress" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step} aria-label="建档进度">
            {STEPS.map((name, i) => (
              <span key={name} className={i < step ? 'is-done' : ''}/>
            ))}
          </div>

          <main className="ob-main" ref={mainRef}>
            <section className="ob-hero" key={`hero-${step}`}>
              <span className="ob-eyebrow">{STEPS[step - 1]}</span>
              <h1 className="ob-title">{copy.title}</h1>
              <p className="ob-sub">{heroSub}</p>
            </section>

            <section className="ob-card" key={`card-${step}`} aria-label={STEPS[step - 1]}>
              {step === 1 ? (
                <div className="ob-body">
                  <div className="ob-group">
                    <div className="ob-group-head">
                      <span className="ob-label">性别</span>
                    </div>
                    <div className="ob-sex" role="group" aria-label="性别">
                      <button
                        type="button"
                        className={`ob-sex-btn${d.sex === 'male' ? ' is-on' : ''}`}
                        aria-pressed={d.sex === 'male'}
                        onClick={() => set({ sex: 'male' })}
                      >
                        <Mars size={18} strokeWidth={2.1} aria-hidden="true"/>
                        <span>男</span>
                      </button>
                      <button
                        type="button"
                        className={`ob-sex-btn${d.sex === 'female' ? ' is-on' : ''}`}
                        aria-pressed={d.sex === 'female'}
                        onClick={() => set({ sex: 'female' })}
                      >
                        <Venus size={18} strokeWidth={2.1} aria-hidden="true"/>
                        <span>女</span>
                      </button>
                    </div>
                  </div>

                  <div className="ob-group">
                    <div className="ob-group-head">
                      <span className="ob-label">基础数值</span>
                      <span className="ob-mini">左右滑动选数值</span>
                    </div>
                    <div className="ob-rulers">
                      <Ruler label="年龄" unit="岁" min={14} max={90} every={10} fallback={30} value={d.age} onChange={(v) => set({ age: v })}/>
                      <Ruler label="身高" unit="cm" min={140} max={200} every={5} fallback={172} value={d.height} onChange={(v) => set({ height: v })}/>
                      <Ruler label="体重" unit="kg" min={35} max={150} every={10} fallback={70} value={d.weight} onChange={(v) => set({ weight: v })}/>
                    </div>
                  </div>

                  <div className="ob-group">
                    <div className="ob-group-head">
                      <span className="ob-label">体脂率</span>
                      <span className="ob-mini">不确定就选「不清楚」</span>
                    </div>
                    <div className="ob-bf-row">
                      <div className="ob-seg" role="group" aria-label="体脂率是否填写">
                        <button
                          type="button"
                          aria-pressed={d.bodyfatUnknown}
                          onClick={() => set({ bodyfatUnknown: true })}
                        >
                          不清楚
                        </button>
                        <button
                          type="button"
                          aria-pressed={!d.bodyfatUnknown}
                          onClick={() => set({ bodyfatUnknown: false })}
                        >
                          填一下
                        </button>
                      </div>
                      {!d.bodyfatUnknown ? (
                        <label className="ob-bf-input">
                          <input
                            type="number"
                            inputMode="decimal"
                            min={5}
                            max={50}
                            step={0.1}
                            placeholder="比如 22"
                            value={d.bodyfat}
                            aria-label="体脂率百分比"
                            onChange={(e) => set({ bodyfat: e.target.value })}
                          />
                          <span>%</span>
                        </label>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}

              {step === 2 ? (
                <div className="ob-step2">
                  <div className="ob-cap">
                    <span>你喜欢怎么动</span>
                    <span className="ob-cap-tag">可多选</span>
                  </div>
                  <div className="ob-list" role="group" aria-label="运动方式（可多选）">
                    {PATH_LIST.map((path) => {
                        const meta = PATH_META[path.id] ?? { Icon: Activity, tone: '#2f5b47', tint: '#e3f0e8' };
                        const Icon = meta.Icon;
                        const on = paths.includes(path.id);
                        return (
                          <button
                            key={path.id}
                            type="button"
                            className={`ob-opt${on ? ' is-on' : ''}`}
                            aria-pressed={on}
                            onClick={() => togglePath(path.id)}
                            style={{ '--tone': meta.tone, '--tint': meta.tint }}
                          >
                            <span className="ob-opt-ico" aria-hidden="true"><Icon size={19} strokeWidth={2}/></span>
                            <span className="ob-opt-copy">
                              <b>{path.name}</b>
                              <small>{path.suitable}</small>
                            </span>
                            <span className="ob-tick" aria-hidden="true">
                              {on ? <Check size={13} strokeWidth={3}/> : null}
                            </span>
                          </button>
                        );
                    })}
                  </div>

                  {paths.includes('gym') ? (
                    <div className="ob-follow">
                      <div className="ob-follow-head">
                        <span className="ob-label">健身房怎么分？</span>
                        <span className="ob-cap-tag">单选</span>
                      </div>
                      <div className="ob-methods" role="group" aria-label="健身房训练方式（单选）">
                        {METHOD_LIST.map((m) => {
                            const on = d.method === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                className={`ob-method${on ? ' is-on' : ''}`}
                                aria-pressed={on}
                                onClick={() => set({ method: m.id })}
                              >
                                <span className="ob-radio" aria-hidden="true"/>
                                <span className="ob-method-body">
                                  <span className="ob-method-top">
                                    <b>{m.name}</b>
                                    <em>{m.daysLabel}</em>
                                  </span>
                                  {on ? <small>{m.intro}</small> : null}
                                </span>
                              </button>
                            );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {paths.includes('sport') ? (
                    <div className="ob-follow">
                      <div className="ob-follow-head">
                        <span className="ob-label">主要玩哪项运动？</span>
                        <span className="ob-cap-tag">单选</span>
                      </div>
                      <div className="ob-ballgrid" role="group" aria-label="球类专项（单选）">
                        {BALL_SPORTS.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            className={`ob-ball${d.sport === s.id ? ' is-on' : ''}`}
                            aria-pressed={d.sport === s.id}
                            onClick={() => set({ sport: s.id })}
                          >
                            {s.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {step === 3 ? (
                <div className="ob-step3">
                  <div className="ob-cap">
                    <span>选一个或多个目标</span>
                    <span className="ob-cap-tag">可多选</span>
                  </div>
                  <div className="ob-list ob-goal-list" role="group" aria-label="训练目标（可多选）">
                    {GOAL_OPTIONS.map((g) => {
                        const meta = GOAL_META[g.key] ?? { Icon: Target, tone: '#2f5b47', tint: '#e3f0e8' };
                        const Icon = meta.Icon;
                        const on = goalKeys.includes(g.key);
                        return (
                          <button
                            key={g.key}
                            type="button"
                            className={`ob-opt ob-goal-opt${on ? ' is-on' : ''}`}
                            aria-pressed={on}
                            onClick={() => toggleGoalKey(g.key)}
                            style={{ '--tone': meta.tone, '--tint': meta.tint }}
                          >
                            <span className="ob-opt-ico" aria-hidden="true"><Icon size={19} strokeWidth={2}/></span>
                            <span className="ob-opt-copy">
                              <b>{g.label}</b>
                              <small>{g.hint}</small>
                            </span>
                            <span className="ob-tick" aria-hidden="true">
                              {on ? <Check size={13} strokeWidth={3}/> : null}
                            </span>
                          </button>
                        );
                    })}
                  </div>

                  <div className="ob-wish-block">
                    <label className="ob-wish-label" htmlFor="ob-wish">
                      <span className="ob-label">也可以补一句自己的想法</span>
                      <span className="ob-cap-tag">选填</span>
                    </label>
                    <textarea
                      id="ob-wish"
                      className="ob-wish"
                      rows={2}
                      maxLength={120}
                      value={d.wish}
                      onChange={(e) => changeWish(e.target.value)}
                      placeholder="比如：想穿衣服显壮一点，或想先把肚子减下去"
                    />
                    <div className="ob-wish-foot">
                      <span>{busy ? '正在理解你的这句话…' : '停一下会自动识别；也可以直接点下一问'}</span>
                      <span className="num">{d.wish.length}/120</span>
                    </div>
                  </div>

                  {note ? <p className="ob-note" role="status">{note}</p> : null}
                  {goal ? (
                    <div className="ob-goal-preview" role="status">
                      <span className="ob-goal-preview-ico" aria-hidden="true"><Sparkles size={15}/></span>
                      <div>
                        <span className="ob-goal-preview-kicker">已识别你的目标</span>
                        <p>{goal.headline}</p>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {step === 4 ? (
                <div className="ob-step4">
                  <div className="ob-time-group">
                    <div className="ob-time-head">
                      <span className="ob-time-label"><CalendarDays size={16} aria-hidden="true"/>每周能练几天</span>
                      <span className="ob-mini">单选</span>
                    </div>
                    <div className="ob-tilegrid ob-daygrid" role="group" aria-label="每周能练几天">
                      {DAY_OPTIONS.map((n) => {
                          const on = d.weekdays?.length === n;
                          return (
                            <button
                              key={n}
                              type="button"
                              className={`ob-numtile${on ? ' is-on' : ''}`}
                              aria-pressed={on}
                              onClick={() => chooseDays(n)}
                            >
                              <span className="ob-numtile-main"><b className="num">{n}</b><small>天</small></span>
                              <span className="ob-numtile-hint">{DAY_HINTS[n]}</span>
                            </button>
                          );
                      })}
                    </div>
                  </div>

                  <div className="ob-time-group">
                    <div className="ob-time-head">
                      <span className="ob-time-label"><Clock size={16} aria-hidden="true"/>每次能练多久</span>
                      <span className="ob-mini">单选</span>
                    </div>
                    <div className="ob-tilegrid ob-mingrid" role="group" aria-label="每次能练多久">
                      {MINUTE_OPTIONS.map((n) => {
                          const on = d.minutes === String(n);
                          return (
                            <button
                              key={n}
                              type="button"
                              className={`ob-numtile${on ? ' is-on' : ''}`}
                              aria-pressed={on}
                              onClick={() => set({ minutes: String(n) })}
                            >
                              <span className="ob-numtile-main"><b className="num">{n}</b><small>分钟</small></span>
                              <span className="ob-numtile-hint">{MINUTE_HINTS[n]}</span>
                            </button>
                          );
                      })}
                    </div>
                  </div>
                  <p className="ob-time-foot">之后在「我的档案」里随时能改。</p>
                </div>
              ) : null}
            </section>
          </main>

          <footer className="ob-foot">
            {step === 4 ? (
              <button type="button" className="ob-skip" onClick={() => finish(true)}>
                <span className="ob-skip-ico" aria-hidden="true"><Sparkles size={15}/></span>
                <span className="ob-skip-copy">
                  <b>跳过，按最能达成目标的节奏排</b>
                  <small>将按「{auto.goalLabel}」排：每周 {auto.days} 天 · 每次 {auto.sessionMinutes} 分钟</small>
                </span>
                <ChevronRight size={17} aria-hidden="true"/>
              </button>
            ) : null}
            <div className={`ob-hint${busy ? ' is-busy' : ''}`} aria-live="polite">{hint}</div>
            <div className="ob-nav">
              <button type="button" className="ob-back" onClick={goBack} disabled={step === 1}>
                <ChevronLeft size={17} strokeWidth={2.4} aria-hidden="true"/>
                上一问
              </button>
              <button
                type="button"
                className="ob-next"
                onClick={() => { void goNext(); }}
                disabled={!canNext}
                aria-busy={busy}
              >
                <span>{nextLabel}</span>
                <ChevronRight size={18} strokeWidth={2.4} aria-hidden="true"/>
              </button>
            </div>
          </footer>
        </div>
      </div>
    );
}
