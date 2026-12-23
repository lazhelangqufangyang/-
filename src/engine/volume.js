import { byId } from './exercises.js';
import { partOf } from './logbook.js';

/**
 * 每个部位的每周建议组数（周总量，按最近 7 天滚动算）。
 * 来源是用户给的标准，不是代码里拍的数字：改这里就等于改判定口径。
 */
export const WEEKLY_SETS = [
    { part: '胸', min: 12, max: 16 },
    { part: '背', min: 10, max: 15 },
    { part: '肩', min: 12, max: 14 },
    { part: '手臂', min: 8, max: 12 },
    { part: '腿', min: 12, max: 20 }
];

/** 臀并进腿：和「个人最好成绩」那条榜同一个口径；核心/有氧不参与评价 */
const INTO = { 胸: '胸', 背: '背', 肩: '肩', 手臂: '手臂', 腿: '腿', 臀: '腿' };

const RANGE_OF = new Map(WEEKLY_SETS.map((r) => [r.part, r]));

/** RPE ≥ 9 视为接近力竭；单日占比超过这个数就不该再劝他加量 */
const HARD_RPE = 9;
const HARD_SHARE = 0.4;

function shiftDate(iso, days) {
    const [y, m, d] = iso.split('-').map(Number);
    const t = new Date(y, m - 1, d + days);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

function partOfLog(l) {
    const ex = byId(l.exId);
    const raw = partOf(ex);
    return INTO[raw] ?? null;
}

/**
 * 训练完成时的评价：只看今天练过的部位，每个部位拿「最近 7 天组数」对上周量区间。
 * 递增热身（slotId === 'ramp'）不算进周总量，那是准备活动。
 */
export function judgeSession({ logs = [], date }) {
    if (!date)
        return null;
    const from = shiftDate(date, -6);
    const inWeek = logs.filter((l) => l && typeof l.date === 'string' && l.date >= from && l.date <= date && l.slotId !== 'ramp');

    const todayLogs = inWeek.filter((l) => l.date === date);
    if (!todayLogs.length)
        return null;

    const parts = [];
    for (const row of WEEKLY_SETS) {
        const mine = inWeek.filter((l) => partOfLog(l) === row.part);
        const today = todayLogs.filter((l) => partOfLog(l) === row.part);
        if (!today.length)
            continue;
        const sets = mine.length;
        const exCount = new Set(today.map((l) => l.exId)).size;
        const rpes = today.map((l) => l.rpe).filter((v) => typeof v === 'number');
        const hard = rpes.filter((v) => v >= HARD_RPE).length;
        const highShare = rpes.length ? hard / rpes.length : 0;

        let status = 'good';
        if (sets > row.max)
            status = 'over';
        else if (sets < row.min)
            status = 'low';
        // 组数够但今天几乎每组都顶到 9：量不缺，缺的是恢复
        else if (highShare >= HARD_SHARE)
            status = 'rest';

        parts.push({
            part: row.part,
            min: row.min,
            max: row.max,
            sets,
            todaySets: today.length,
            exCount,
            avgRpe: rpes.length ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10 : null,
            highShare,
            status,
            over: Math.max(0, sets - row.max),
            short: Math.max(0, row.min - sets)
        });
    }

    if (!parts.length)
        return null;

    const pick = (s) => parts.filter((p) => p.status === s).sort((a, b) => (b.over + b.short + b.avgRpe) - (a.over + a.short + a.avgRpe))[0];
    const over = pick('over');
    const rest = pick('rest');
    const low = pick('low');
    const good = parts.find((p) => p.status === 'good');

    let tone = 'good';
    let target = good ?? parts[0];
    if (over) {
        tone = 'over';
        target = over;
    }
    else if (rest) {
        tone = 'rest';
        target = rest;
    }
    else if (low) {
        tone = 'low';
        target = low;
    }

    const { part, todaySets, exCount } = target;
    let headline = '';
    let detail = '';

    if (tone === 'over') {
        headline = `${part}今天练得很足了，先让它歇两天吧`;
        detail = '接下来换别的部位练，睡够觉，等它缓过来再回来。';
    }
    else if (tone === 'rest') {
        headline = `${part}今天已经练到位了，别再往上加啦`;
        detail = '明天换个部位，或者干脆休息一天——恢复也是训练的一部分。';
    }
    else if (tone === 'low') {
        headline = `今天${part}收得有点早，下次再慢慢加一点`;
        detail = exCount === 1 && todaySets >= 5
            ? `今天全靠一个动作撑着，下次换两个角度分开练，比一直加组舒服。`
            : '下次多做一个动作，或者每个动作多加一组，不着急。';
    }
    else {
        headline = `${part}今天刚刚好`;
        detail = exCount === 1 && todaySets >= 6
            ? '一个动作撑下来的，下次换两个角度，刺激会更均匀一些。'
            : '就这样稳稳地来，下次也不用加。';
    }

    return { tone, headline, detail, parts, target: part };
}
