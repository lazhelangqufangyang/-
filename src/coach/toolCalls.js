import { AREA_CHOICES } from '../engine/areas.js';
import { addDaysIso, todayIso } from '../engine/time.js';
import { mondayOf } from '../engine/weekplan.js';

/**
 * 把模型返回的 tool_calls 翻译成本机的 action。
 * 模型只负责“说要干什么”，这里做白名单校验：部位、周几、scope、数量上限，
 * 不合格的直接丢掉，绝不因为模型说错就把计划改坏。
 */

const WEEK_LABEL = { 1: '周一', 2: '周二', 3: '周三', 4: '周四', 5: '周五', 6: '周六', 7: '周日' };
const MAX_CALLS = 12;
const MAX_AREAS = 6;
const MAX_NAMES = 5;

function parseArgs(call) {
    try {
        const value = JSON.parse(call?.function?.arguments || '{}');
        return value && typeof value === 'object' ? value : {};
    }
    catch {
        return {};
    }
}

function areasOf(value) {
    if (!Array.isArray(value))
        return [];
    const out = [];
    for (const item of value) {
        if (typeof item === 'string' && AREA_CHOICES.includes(item) && !out.includes(item))
            out.push(item);
    }
    return out.slice(0, MAX_AREAS);
}

export function actionsFromToolCalls(calls, now = todayIso()) {
    const actions = [];
    const logs = [];
    const asks = [];
    const notes = [];
    const list = Array.isArray(calls) ? calls.slice(0, MAX_CALLS) : [];
    const monday = mondayOf(now);

    for (const call of list) {
        const name = call?.function?.name;
        const args = parseArgs(call);

        if (name === 'set_day') {
            const weekday = Number(args.weekday);
            if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7)
                continue;
            // 教练改计划默认永久：模型没写 scope 或写成 longterm 都按长期
            const scope = args.scope === 'week' ? 'week' : 'longterm';
            const date = addDaysIso(monday, weekday - 1);
            if (scope === 'week' && date < now) {
                notes.push(`${WEEK_LABEL[weekday]}这周已经过了；要长期改就说「以后${WEEK_LABEL[weekday]}…」`);
                continue;
            }
            if (args.rest === true) {
                actions.push({ kind: 'restDay', date, scope });
                continue;
            }
            const areas = areasOf(args.areas);
            if (areas.length)
                actions.push({ kind: 'dayArea', date, area: areas.join('+'), scope });
            continue;
        }

        if (name === 'set_cardio') {
            if (args.value === 'on' || args.value === 'off')
                actions.push({ kind: 'cardio', value: args.value, scope: args.scope === 'week' ? 'week' : 'longterm' });
            continue;
        }

        if (name === 'avoid') {
            const names = (Array.isArray(args.names) ? args.names : [])
                .filter((n) => typeof n === 'string' && n.trim())
                .map((n) => n.trim().slice(0, 20))
                .slice(0, MAX_NAMES);
            if (names.length)
                actions.push({ kind: 'avoid', names });
            continue;
        }

        if (name === 'set_gym') {
            if (args.value === 'home' || args.value === 'gym')
                actions.push({ kind: 'gym', value: args.value });
            continue;
        }

        if (name === 'log_measure') {
            const weightKg = Number(args.weightKg);
            const waistCm = Number(args.waistCm);
            const hasWeight = Number.isFinite(weightKg) && weightKg >= 20 && weightKg <= 300;
            const hasWaist = Number.isFinite(waistCm) && waistCm >= 30 && waistCm <= 200;
            if (hasWeight || hasWaist)
                actions.push({ kind: 'measure', date: now, weightKg: hasWeight ? weightKg : null, waistCm: hasWaist ? waistCm : null });
            else
                logs.push('log_measure');
            continue;
        }

        if (name === 'log_meal' || name === 'log_activity') {
            logs.push(name);
            if (typeof args.note === 'string' && args.note.trim())
                notes.push(args.note.trim().slice(0, 80));
            continue;
        }

        if (name === 'ask') {
            if (typeof args.question === 'string' && args.question.trim())
                asks.push(args.question.trim().slice(0, 160));
        }
    }

    return { actions, logs, asks, notes };
}
