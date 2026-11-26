/**
 * 徽章：只按本机记录实时推导，不落库。
 * 口径是「曾经达成过就算」——回溯到最早那条记录开始算，新老数据一视同仁。
 */
import { byId } from './exercises.js';
import { partOf, setTonnage } from './logbook.js';

export const BADGES = [
    { id: 'first', name: '初次训练', desc: '完成第一次训练' },
    { id: 'iron', name: '钢铁意志', desc: '完成一次完整训练' },
    { id: 'streak', name: '连续7天', desc: '连续训练七天' },
    { id: 'pr', name: 'PR突破', desc: '刷新个人最佳记录' },
    { id: 'volume', name: '容量王者', desc: '单日训练容量破纪录' },
    { id: 'cardio', name: '有氧达人', desc: '完成有氧训练挑战' },
    { id: 'core', name: '核心稳定', desc: '完成核心专项训练' },
    { id: 'morning', name: '晨练先锋', desc: '在清晨完成训练' }
];

const DAY_MS = 86400000;

/** 递增热身不算：它只是把重量爬上去，不代表完成了正式组 */
function workSets(logs) {
    return logs.filter((l) => l && l.slotId !== 'ramp' && typeof l.reps === 'number' && l.reps > 0);
}

function dayGap(from, to) {
    const a = Date.parse(`${from}T00:00:00Z`);
    const b = Date.parse(`${to}T00:00:00Z`);
    return Number.isFinite(a) && Number.isFinite(b) ? (b - a) / DAY_MS : NaN;
}

/** 同一天只算一格，找出最长的一段连续日期 */
function longestDailyRun(dates) {
    const list = [...new Set(dates)].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    let best = 0;
    let run = 0;
    for (let i = 0; i < list.length; i += 1) {
        run = i > 0 && dayGap(list[i - 1], list[i]) === 1 ? run + 1 : 1;
        if (run > best)
            best = run;
    }
    return best;
}

/** 按日期升序走一遍，后一天比之前所有天都大才算破纪录 */
function beatEarlier(days) {
    const dates = [...days.keys()].sort();
    let max = 0;
    let earned = false;
    for (const date of dates) {
        const value = days.get(date) ?? 0;
        if (max > 0 && value > max)
            earned = true;
        if (value > max)
            max = value;
    }
    return earned;
}

/** 执行表上的计划组全部记满，才算完成一次完整训练 */
function finishedPlannedSheet(sheets, logs) {
    const perDay = new Map();
    for (const l of logs)
        perDay.set(l.date, (perDay.get(l.date) ?? 0) + 1);
    return sheets.some((sheet) => {
        const slots = Array.isArray(sheet?.slots) ? sheet.slots : [];
        const skipped = Array.isArray(sheet?.skipped) ? sheet.skipped : [];
        const planned = slots
            .filter((s) => !skipped.includes(s.id))
            .reduce((n, s) => n + (Array.isArray(s.setPlan) ? s.setPlan.length : 0), 0);
        return planned > 0 && (perDay.get(sheet.date) ?? 0) >= planned;
    });
}

/** 负重动作看重量，纯自重动作看次数：各自跟自己的历史比 */
function brokeRecord(logs) {
    const byEx = new Map();
    for (const l of logs) {
        const days = byEx.get(l.exId) ?? new Map();
        const day = days.get(l.date) ?? { weight: 0, reps: 0 };
        day.weight = Math.max(day.weight, typeof l.weightKg === 'number' ? l.weightKg : 0);
        day.reps = Math.max(day.reps, l.reps);
        days.set(l.date, day);
        byEx.set(l.exId, days);
    }
    for (const days of byEx.values()) {
        const loaded = [...days.values()].some((v) => v.weight > 0);
        const metric = new Map([...days].map(([date, v]) => [date, loaded ? v.weight : v.reps]));
        if (metric.size > 1 && beatEarlier(metric))
            return true;
    }
    return false;
}

/** 单日总容量：只累加能折成公斤的组 */
function brokeVolume(logs) {
    const days = new Map();
    for (const l of logs) {
        const tonnage = setTonnage(l, byId(l.exId));
        if (tonnage > 0)
            days.set(l.date, (days.get(l.date) ?? 0) + tonnage);
    }
    return days.size > 1 && beatEarlier(days);
}

function trainedCore(logs, acts) {
    return (logs.some((l) => {
        const ex = byId(l.exId);
        return Boolean(ex) && partOf(ex) === '核心';
    }) || acts.some((a) => Array.isArray(a.areas) && a.areas.includes('核心')));
}

function enoughCardio(acts) {
    return acts.some((a) => typeof a.minutes === 'number' && a.minutes >= 30
        && (a.kind === 'cardio' || (Array.isArray(a.exIds) && a.exIds.some((id) => byId(id)?.pattern === 'cardio'))));
}

function earlyBird(logs) {
    return logs.some((l) => {
        const ts = Date.parse(l.ts ?? '');
        if (!Number.isFinite(ts))
            return false;
        const hour = new Date(ts).getHours();
        return hour >= 5 && hour < 9;
    });
}

/** 返回 { [badgeId]: 是否已获得 } */
export function computeBadges({ setLogs = [], activityLogs = [], sheets = [] } = {}) {
    const logs = Array.isArray(setLogs) ? setLogs : [];
    const acts = Array.isArray(activityLogs) ? activityLogs : [];
    const sheetList = Array.isArray(sheets) ? sheets : [];
    const work = workSets(logs);
    return {
        first: work.length > 0,
        iron: finishedPlannedSheet(sheetList, logs),
        streak: longestDailyRun([...work.map((l) => l.date), ...acts.map((a) => a.date)]) >= 7,
        pr: brokeRecord(work),
        volume: brokeVolume(work),
        cardio: enoughCardio(acts),
        core: trainedCore(work, acts),
        morning: earlyBird(work)
    };
}

/** 今天这一练新拿到的徽章：把今天的记录摘出去再比一次 */
export function badgesEarnedOn(state, date) {
    const after = computeBadges(state);
    const before = computeBadges({
        ...state,
        setLogs: (state.setLogs ?? []).filter((l) => l.date !== date),
        sheets: (state.sheets ?? []).filter((s) => s.date !== date)
    });
    return BADGES.filter((badge) => after[badge.id] && !before[badge.id]);
}
