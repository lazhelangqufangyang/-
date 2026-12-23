import { AREA_PATTERN } from './areas.js';
import { byId } from './exercises.js';
import { addDaysIso, weekdayOf } from './time.js';
import { weekdayName } from './goals.js';

/**
 * 恢复建议（跨天）：
 * - 只读已经发生的记录，按日期汇总，所以从日历里补记的运动也会自然算进来；
 * - 篮球这类运动用 sRPE（RPE × 分钟），力量训练用总次数 × 整次 RPE（没有整次 RPE 就用每组 RPE 的均值）；
 * - 最近 3/7 天负荷只当相对个人的信号，不叫 ACWR，也不拿某个固定比值直接断伤；
 * - 真正落到“明天怎么办”时，结合部位重叠和今早的睡眠/酸痛/疲劳/压力，输出正常/待确认/减量/休息。
 */

const AREA_ORDER = ['胸', '背', '肩', '手臂', '腿', '臀', '核心', '有氧'];
const BIG_AREAS = new Set(['胸', '背', '腿', '臀', '核心']);

/** 项目 → 主要用到的部位；这些都是经验映射，补记时没有填部位时用它兜底 */
const SPORT_AREAS = {
    篮球: ['腿', '核心'],
    足球: ['腿', '核心'],
    网球: ['手臂', '腿', '核心'],
    羽毛球: ['手臂', '腿', '核心'],
    乒乓球: ['手臂', '核心'],
    排球: ['手臂', '腿', '核心'],
    游泳: ['背', '肩', '核心'],
    '爬山 / 徒步': ['腿', '臀'],
    骑行: ['腿'],
    '搏击 / 拳击': ['腿', '核心', '手臂', '肩']
};
/** 没填 RPE 时的保守先验：只用来把缺失值算成一个“大概中等偏上”，界面上会写明是估算 */
const SPORT_RPE = {
    篮球: 7,
    足球: 7,
    网球: 6,
    羽毛球: 6,
    乒乓球: 5,
    排球: 6,
    游泳: 6,
    '爬山 / 徒步': 5,
    骑行: 5,
    '搏击 / 拳击': 8
};
const DEFAULT_RPE = { sport: 6, cardio: 5, walk: 3, other: 5, lift: 7 };

export const READINESS_FIELDS = [
    { key: 'sleep', label: '睡眠', options: [{ value: 3, label: '好' }, { value: 2, label: '一般' }, { value: 1, label: '差' }] },
    { key: 'soreness', label: '酸痛', options: [{ value: 3, label: '不酸' }, { value: 2, label: '轻微' }, { value: 1, label: '明显' }] },
    { key: 'fatigue', label: '疲劳', options: [{ value: 3, label: '不累' }, { value: 2, label: '一般' }, { value: 1, label: '很累' }] },
    { key: 'stress', label: '压力', options: [{ value: 3, label: '轻松' }, { value: 2, label: '一般' }, { value: 1, label: '很大' }] }
];

function numberOrNull(value, min, max) {
    const n = Number(value);
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

function uniqueAreas(list) {
    const set = new Set(list);
    return AREA_ORDER.filter((area) => set.has(area));
}

function areasOfExercise(ex) {
    if (!ex)
        return [];
    const text = `${(ex.muscles ?? []).join(' ')} ${ex.name ?? ''}`;
    const out = Object.keys(AREA_PATTERN).filter((area) => AREA_PATTERN[area].test(text));
    if (ex.pattern === 'cardio')
        out.push('有氧');
    return uniqueAreas(out);
}

function areasOfExerciseId(id) {
    return areasOfExercise(byId(id));
}

function activityAreas(a) {
    const out = new Set(Array.isArray(a.areas) ? a.areas : []);
    for (const id of a.exIds ?? [])
        for (const area of areasOfExerciseId(id))
            out.add(area);
    for (const name of String(a.name ?? '').split('、')) {
        const key = name.trim();
        for (const area of SPORT_AREAS[key] ?? [])
            out.add(area);
    }
    return uniqueAreas([...out]);
}

function activityRpe(a) {
    const own = numberOrNull(a.feel, 1, 10);
    if (own != null)
        return { rpe: own, estimated: false };
    const names = String(a.name ?? '').split('、').map((s) => s.trim());
    const priors = names.map((name) => SPORT_RPE[name]).filter((n) => n != null);
    return {
        rpe: priors.length ? Math.max(...priors) : DEFAULT_RPE[a.kind] ?? 6,
        estimated: true
    };
}

function readinessMetric(entry) {
    if (!entry)
        return { count: 0, average: null, tone: 'unknown', areas: [], values: {} };
    const values = READINESS_FIELDS.map((f) => numberOrNull(entry[f.key], 1, 3)).filter((n) => n != null);
    const average = values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null;
    let tone = 'unknown';
    if (values.length >= 2) {
        if (average <= 1.75)
            tone = 'poor';
        else if (average >= 2.5)
            tone = 'good';
        else
            tone = 'mixed';
    }
    return {
        count: values.length,
        average,
        tone,
        values: Object.fromEntries(READINESS_FIELDS
            .map((f) => [f.key, numberOrNull(entry[f.key], 1, 3)])
            .filter(([, n]) => n != null)),
        // 只有真把酸痛填成“有点/明显”时，部位才用来做局部重叠判断
        areas: entry.soreness !== 3 && Array.isArray(entry.sorenessAreas)
            ? uniqueAreas(entry.sorenessAreas)
            : []
    };
}

function latestReadiness(state, date) {
    let hit = null;
    for (const entry of state.readinessLogs ?? []) {
        if (entry?.date !== date)
            continue;
        if (!hit || String(entry.ts ?? '') >= String(hit.ts ?? ''))
            hit = entry;
    }
    return hit;
}

function ensureDay(map, date) {
    let day = map.get(date);
    if (!day) {
        day = {
            date,
            sets: 0,
            reps: 0,
            setRpes: [],
            sessionRpeCandidates: [],
            liftActivities: [],
            activity: 0,
            activitySources: [],
            areas: new Set()
        };
        map.set(date, day);
    }
    return day;
}

/**
 * 按日期把两类负荷分开算：
 * - strength：力量训练容量（次数）× 强度（整次 RPE，缺了用每组 RPE 均值）
 * - activity：其它带时长的运动（sRPE = RPE × 分钟）
 * 两边量纲不同，后面分别和自己的基线比，不直接相加。
 */
export function dailyLoads(state) {
    const map = new Map();
    for (const log of state.setLogs ?? []) {
        if (!log?.date)
            continue;
        const day = ensureDay(map, log.date);
        const reps = Math.max(0, Number(log.reps) || 0);
        day.sets += 1;
        day.reps += reps;
        const rpe = numberOrNull(log.rpe, 1, 10);
        if (rpe != null)
            day.setRpes.push(rpe);
        for (const area of areasOfExerciseId(log.exId))
            day.areas.add(area);
    }
    for (const session of state.sessionLogs ?? []) {
        if (!session?.date)
            continue;
        const day = ensureDay(map, session.date);
        const rpe = numberOrNull(session.rpe, 1, 10);
        if (rpe != null)
            day.sessionRpeCandidates.push({ rpe, ts: session.ts ?? '' });
    }
    for (const activity of state.activityLogs ?? []) {
        if (!activity?.date)
            continue;
        const day = ensureDay(map, activity.date);
        if (activity.kind === 'lift') {
            const rpe = numberOrNull(activity.feel, 1, 10);
            if (rpe != null)
                day.sessionRpeCandidates.push({ rpe, ts: activity.ts ?? '' });
            for (const area of activityAreas(activity))
                day.areas.add(area);
            day.liftActivities.push(activity);
            continue;
        }
        const minutes = Number(activity.minutes) || 0;
        const info = activityRpe(activity);
        if (minutes > 0) {
            day.activity += minutes * info.rpe;
            day.activitySources.push({ name: activity.name || '运动', minutes, rpe: info.rpe, estimated: info.estimated });
        }
        for (const area of activityAreas(activity))
            day.areas.add(area);
    }
    for (const day of map.values()) {
        day.sessionRpeCandidates.sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
        const latest = day.sessionRpeCandidates[day.sessionRpeCandidates.length - 1];
        day.sessionRpe = latest?.rpe ?? null;
        day.averageSetRpe = day.setRpes.length
            ? day.setRpes.reduce((sum, n) => sum + n, 0) / day.setRpes.length
            : null;
        day.strength = day.reps > 0
            ? day.reps * (day.sessionRpe ?? day.averageSetRpe ?? 7)
            : 0;
        // 只记了“练了一场”但没拆组：有时长的才按 RPE × 分钟兜底，避免重复算
        if (!day.strength && day.reps === 0) {
            for (const activity of day.liftActivities) {
                const minutes = Number(activity.minutes) || 0;
                if (minutes <= 0)
                    continue;
                const rpe = numberOrNull(activity.feel, 1, 10) ?? 7;
                day.strength += minutes * rpe;
            }
        }
        day.areaList = uniqueAreas([...day.areas]);
    }
    return map;
}

function channelStats(loads, asOfDate, field) {
    let baseSum = 0;
    let acute3 = 0;
    let acute7 = 0;
    let activeDays = 0;
    for (let i = 0; i < 28; i += 1) {
        const date = addDaysIso(asOfDate, -i);
        const load = loads.get(date)?.[field] ?? 0;
        baseSum += load;
        if (load > 0)
            activeDays += 1;
        if (i < 3)
            acute3 += load;
        if (i < 7)
            acute7 += load;
    }
    const average = baseSum / 28;
    return {
        average,
        ratio3: average > 0 ? acute3 / (average * 3) : null,
        ratio7: average > 0 ? acute7 / (average * 7) : null,
        acute3,
        acute7,
        activeDays
    };
}

function loadSignal(loads, asOfDate) {
    const strength = channelStats(loads, asOfDate, 'strength');
    const activity = channelStats(loads, asOfDate, 'activity');
    const dated = new Set();
    for (let i = 0; i < 28; i += 1) {
        const d = loads.get(addDaysIso(asOfDate, -i));
        if (d && (d.strength > 0 || d.activity > 0))
            dated.add(d.date);
    }
    const activeDays = dated.size;
    const quality = activeDays === 0 ? 'none' : activeDays >= 14 ? 'high' : activeDays >= 7 ? 'medium' : 'low';
    const candidates = [];
    for (const [kind, stats] of [['strength', strength], ['activity', activity]]) {
        // 这条通道最近 4 周里至少出现过 4 天，才拿它的平均值当基线；
        // 只练过一两次就和自己比，比值会虚高成“暴增”，那不是科学信号。
        if (stats.activeDays < 4)
            continue;
        if (stats.ratio3 != null)
            candidates.push({ kind, window: 3, ratio: stats.ratio3 });
        if (stats.ratio7 != null)
            candidates.push({ kind, window: 7, ratio: stats.ratio7 });
    }
    const top = candidates.sort((a, b) => b.ratio - a.ratio)[0] ?? null;
    return { strength, activity, activeDays, quality, top };
}

function plannedDay(state, date) {
    const days = state.weekPlan?.days;
    if (days && date in days) {
        const day = days[date] ?? null;
        return { day, known: true, inPlan: true, rest: !day || !(day.exerciseIds?.length || day.activity) };
    }
    const fallback = state.framework?.days?.find((d) => d.weekday === weekdayOf(date)) ?? null;
    return {
        day: fallback,
        known: Boolean(fallback),
        inPlan: false,
        // 什么计划都没有时不冒充“休息日”：可能只是还没排或下周一才重排
        rest: fallback ? !(fallback.exerciseIds?.length || fallback.activity) : false
    };
}

function areasOfDay(day) {
    const out = new Set();
    for (const id of day?.exerciseIds ?? [])
        for (const area of areasOfExerciseId(id))
            out.add(area);
    if (day?.activity?.name) {
        for (const name of String(day.activity.name).split('、')) {
            for (const area of SPORT_AREAS[name.trim()] ?? [])
                out.add(area);
        }
    }
    return uniqueAreas([...out]);
}

function recentAreaList(loads, asOfDate, days = 2) {
    const out = new Set();
    for (let i = 0; i < days; i += 1) {
        const day = loads.get(addDaysIso(asOfDate, -i));
        for (const area of day?.areaList ?? [])
            out.add(area);
    }
    return uniqueAreas([...out]);
}

function dateMention(date, state, targetDate, today) {
    if (date === today)
        return '今天';
    if (date === addDaysIso(today, -1))
        return '昨天';
    if (date === targetDate)
        return '当天';
    return `${Number(date.slice(5, 7))} 月 ${Number(date.slice(8, 10))} 日`;
}

function sourceLine(day, date, state, targetDate, today) {
    if (!day)
        return null;
    const bits = [];
    if (day.sets > 0) {
        const areas = day.areaList?.slice(0, 2).join('/');
        const rpe = day.sessionRpe ?? day.averageSetRpe;
        bits.push(`力量 ${day.sets} 组${rpe != null ? `（RPE ${Math.round(rpe * 10) / 10}）` : ''}${areas ? ` · ${areas}` : ''}`);
    }
    for (const item of day.activitySources.slice(0, 2)) {
        bits.push(`${item.name} ${Math.round(item.minutes)} 分钟（RPE ${item.rpe}${item.estimated ? '，估算' : ''}）`);
    }
    if (!bits.length)
        return null;
    return `${dateMention(date, state, targetDate, today)} ${bits.join('、')}`;
}

function recentSources(loads, state, targetDate, asOfDate, today) {
    const out = [];
    for (let i = 0; i < 2; i += 1) {
        const date = addDaysIso(asOfDate, -i);
        const line = sourceLine(loads.get(date), date, state, targetDate, today);
        if (line)
            out.push(line);
    }
    return out;
}

const LEVEL_LABEL = { 0: '正常', 1: '待确认', 2: '减量', 3: '休息' };
const LEVEL_TEXT = { 0: '按计划', 1: '先看状态', 2: '减量', 3: '休息' };

function levelFromSignal(signal) {
    if (!signal.top)
        return signal.activity.acute3 > 0 || signal.strength.acute3 > 0 ? 1 : 0;
    const ratio = signal.top.ratio;
    if (ratio >= 1.35)
        return 2;
    if (ratio >= 1.15)
        return 1;
    return 0;
}

function mainAction(level, provisional) {
    if (provisional)
        return level >= 2 ? 2 : 1;
    return level;
}

function targetAdvice({
    loads,
    state,
    date,
    today,
    targetDate,
    asOfDate,
    provisional,
    readiness,
    planned
}) {
    const signal = loadSignal(loads, asOfDate);
    let level = levelFromSignal(signal);
    if (provisional)
        level = mainAction(level, true);
    if (signal.quality === 'none')
        level = 0;

    const plannedAreas = areasOfDay(planned.day);
    const recentAreas = recentAreaList(loads, asOfDate);
    const overlap = plannedAreas.filter((area) => recentAreas.includes(area));
    if (overlap.length && !planned.rest) {
        const big = overlap.some((area) => BIG_AREAS.has(area));
        level = Math.max(level, big ? 2 : 1);
    }

    const readinessAreas = readiness?.areas ?? [];
    const soreOverlap = readinessAreas.filter((area) => plannedAreas.includes(area));
    if (soreOverlap.length && !planned.rest) {
        const big = soreOverlap.some((area) => BIG_AREAS.has(area));
        level = Math.max(level, big ? 2 : 1);
    }

    if (readiness?.tone === 'poor') {
        if (level >= 2)
            level = 3;
        else
            level = Math.max(level, 2);
    }

    if (planned.rest) {
        level = 0;
    }

    if (date > addDaysIso(today, 1)) {
        level = planned.rest ? 0 : Math.max(level, 1);
    }

    const status = planned.rest
        ? 'rest-day'
        : date > addDaysIso(today, 1)
            ? 'watch'
            : level === 0
                ? 'normal'
                : level === 1
                    ? 'watch'
                    : level === 2
                        ? 'reduce'
                        : 'rest';
    const label = status === 'rest-day'
        ? '休息日'
        : status === 'normal'
            ? '正常'
            : status === 'watch'
                ? '待确认'
                : status === 'reduce'
                    ? '减量'
                    : '休息';

    const reasons = [];
    if (planned.rest) {
        reasons.push('这天本来就是休息日');
    }
    else {
        for (const line of recentSources(loads, state, date, asOfDate, today))
            reasons.push(line);
        if (signal.top && level > 0) {
            const kindWord = signal.top.kind === 'strength' ? '力量训练' : '运动';
            reasons.push(`最近 ${signal.top.window} 天${kindWord}负荷高于你过去 4 周的平均水平`);
        }
        if (!signal.top && (signal.strength.acute3 > 0 || signal.activity.acute3 > 0))
            reasons.push('记录还少，暂时没有足够的 4 周基线，先按保守规则看');
        if (overlap.length)
            reasons.push(`${planned.day?.role ?? planned.day?.focus ?? '这天的计划'}和近两天练过的 ${overlap.join('、')} 重叠`);
        if (soreOverlap.length)
            reasons.push(`今早 ${soreOverlap.join('、')} 还酸痛`);
        if (readiness?.tone === 'poor')
            reasons.push('今早睡眠/酸痛/疲劳/压力信号偏差');
    }
    if (signal.quality === 'low' && !planned.rest)
        reasons.push('最近 4 周记录还少，这条建议的置信度较低');
    if (!planned.known && !planned.rest)
        reasons.push('这天的计划还没排出来，先按目前负荷预留');

    let detail = '';
    if (planned.rest) {
        detail = '保持休息，不用补练；想动就散步或拉伸。';
    }
    else if (date > addDaysIso(today, 1)) {
        detail = level >= 2
            ? '到那天早上再按状态确认；目前看负荷偏高，先按轻量或休息预留。'
            : '到那天早上再按状态确认。';
    }
    else if (status === 'rest') {
        detail = '建议休息，或只做拉伸、散步这类主动恢复；如果状态明显好转，再改成轻量。';
    }
    else if (status === 'reduce') {
        detail = `减量：每个动作少 1 组，${overlap.length ? overlap.join('、') : '和近两天重叠的部位'}别练到力竭。`;
    }
    else if (status === 'watch') {
        detail = '先按原计划热身；热身不顺、酸痛明显或主观很累，就降一档。';
    }
    else if (!planned.known && !planned.rest) {
        detail = '先挑动作或生成周计划，今天就有明确的清单。';
    }
    else {
        detail = '按原计划练；热身后状态不对再降一档。';
    }

    const canApply = planned.inPlan && !planned.rest && date <= addDaysIso(today, 1) && !provisional;
    const applied = status === 'reduce' && Number(planned.day?.setsCut) > 0;
    const applyKind = canApply && status === 'reduce' && !applied
        ? 'reduce'
        : canApply && status === 'rest'
            ? 'rest'
            : null;

    return {
        date,
        rel: date === today ? '今天' : date === addDaysIso(today, 1) ? '明天' : '后天',
        weekday: weekdayName(weekdayOf(date)),
        status,
        level,
        label,
        detail,
        provisional,
        awaitingReadiness: date <= addDaysIso(today, 1) && readiness.count === 0,
        likelyRest: status === 'rest',
        couldBeRest: status === 'reduce',
        known: planned.known,
        planned: !planned.rest,
        planRole: planned.day?.role ?? planned.day?.focus ?? '',
        plannedAreas,
        recentAreas,
        overlap,
        reasons,
        applyKind,
        applied,
        setsCut: Number(planned.day?.setsCut) || 0,
        dataQuality: signal.quality,
        ...(readiness ? { readiness } : {})
    };
}

/**
 * @param {object} state
 * @param {string} today 今天 YYYY-MM-DD
 * @returns 一条今天/明天/后天的跨天恢复建议
 */
export function recoveryAdvice(state, today) {
    const loads = dailyLoads(state);
    const todayReadiness = readinessMetric(latestReadiness(state, today));
    const yesterdayDate = addDaysIso(today, -1);
    const yesterdayLoad = loads.get(yesterdayDate) ?? null;
    const yesterday = yesterdayLoad
        ? {
            date: yesterdayDate,
            areas: yesterdayLoad.areaList ?? [],
            sets: yesterdayLoad.sets ?? 0,
            reps: yesterdayLoad.reps ?? 0,
            rpe: yesterdayLoad.sessionRpe ?? yesterdayLoad.averageSetRpe ?? null,
            activities: (yesterdayLoad.activitySources ?? []).map((item) => ({
                name: item.name,
                minutes: item.minutes,
                rpe: item.rpe,
                estimated: item.estimated
            }))
        }
        : null;
    const days = [0, 1, 2].map((offset) => {
        const date = addDaysIso(today, offset);
        const provisional = offset === 2;
        const asOfDate = offset === 0 ? addDaysIso(today, -1) : today;
        const planned = plannedDay(state, date);
        const readiness = offset === 0 ? todayReadiness : readinessMetric(latestReadiness(state, date));
        const advice = targetAdvice({
            loads,
            state,
            date,
            today,
            targetDate: date,
            asOfDate,
            provisional,
            readiness,
            planned
        });
        return advice;
    });

    const urgent = days.find((d) => d.status === 'rest') ?? days.find((d) => d.status === 'reduce');
    const todayDay = days[0];
    const headlineDay = urgent ?? todayDay;
    let title = '';
    if (headlineDay.status === 'rest-day')
        title = `${headlineDay.rel}是休息日`;
    else if (headlineDay.status === 'reduce')
        title = `${headlineDay.rel}建议减量`;
    else if (headlineDay.status === 'rest')
        title = `${headlineDay.rel}建议休息`;
    else if (headlineDay.status === 'watch')
        title = `${headlineDay.rel}先看状态`;
    else if (headlineDay.status === 'normal' && !headlineDay.known)
        title = `${headlineDay.rel}还没排计划`;
    else
        title = `${headlineDay.rel}可以按计划练`;

    const summaryReasons = headlineDay.reasons.filter((x) => !x.includes('置信度'));
    const summary = summaryReasons.slice(0, 2).join('；');
    return {
        today,
        days,
        headline: {
            date: headlineDay.date,
            rel: headlineDay.rel,
            status: headlineDay.status,
            title,
            tone: headlineDay.status,
            reason: summary
        },
        todayReadiness,
        topSignal: loadSignal(loads, today),
        dataQuality: days[0].dataQuality,
        yesterday
    };
}

/** 只给界面用：当天是否已经有完整/部分主观状态 */
export function readinessStatus(readiness) {
    return readiness?.tone ?? 'unknown';
}

export { LEVEL_LABEL, LEVEL_TEXT };
