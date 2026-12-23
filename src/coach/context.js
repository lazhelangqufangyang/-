import { INJURY_LABELS } from '../types.js';
import { byId } from '../engine/exercises.js';
import { PATTERN_TEACH } from '../engine/teach.js';
import { addDaysIso, todayIso, weekdayOf } from '../engine/time.js';
import { weekDates } from '../engine/weekplan.js';
import { weekdayName } from '../engine/goals.js';
import { dietTargets } from '../engine/diet.js';
import { burnOf } from '../engine/burn.js';
import { exercisesOf } from './intents.js';

/** 问热量/饮食的问题：不带训练计划，免得每句都扯回今天练什么 */
const NUTRITION_RE = /(热|卡|千卡|大卡|kcal|吃|饮食|蛋白|碳水|脂肪|代谢|摄入|减脂|增重|体重)/;

/**
 * 给模型看的训练摘要。
 * 只发结构化字段，不发备注/聊天原文；控制在 12k 字符以内。
 * 目的不是“让模型知道一切”，而是让它知道今天该看哪几个数。
 */

function clip(value, max = 120) {
    return String(value ?? '').replace(/\s+/g, ' ').slice(0, max);
}

function cautionOf(ex) {
    if (!ex?.caution)
        return [];
    return Object.entries(ex.caution)
        .filter(([, text]) => text)
        .map(([area, text]) => `${INJURY_LABELS[area] ?? area}：${clip(text, 60)}`);
}

function teachOf(ex) {
    const pattern = ex?.pattern ? PATTERN_TEACH[ex.pattern] : null;
    if (!pattern)
        return null;
    return {
        steps: pattern.steps.slice(0, 3).map((x) => clip(x, 70)),
        mistakes: pattern.mistakes.slice(0, 3).map((x) => clip(x, 60))
    };
}

function exerciseBrief(ex) {
    if (!ex)
        return null;
    return {
        name: ex.name,
        pattern: ex.pattern,
        muscles: ex.muscles,
        form: clip(ex.form, 80),
        caution: cautionOf(ex),
        avoid: ex.avoid ?? [],
        teach: teachOf(ex)
    };
}

function fmtLoad(value, unit) {
    if (value === null || value === undefined)
        return '自重';
    return unit === '每手kg' ? `${value}kg/手` : `${value}kg`;
}

/** 一组记录写成「80kg×5」；递减组写成「7kg×2组 5kg×1组」 */
function setText(log, unit) {
    if (log.dropSteps?.length) {
        return log.dropSteps
            .map((s) => `${fmtLoad(s.weightKg, unit)}×${Math.max(1, s.sets)}组`)
            .join(' ');
    }
    return `${fmtLoad(log.weightKg, unit)}×${log.reps ?? '?'}`;
}

/**
 * 用户实际按组记下的东西，按动作合并。
 * 这是教练唯一能当作「他今天做了什么重量」的来源：
 * 计划里的 weightKg 只是 App 的建议，不是已完成的数据。
 */
function actualsOf(logs = []) {
    const groups = new Map();
    for (const log of logs) {
        if (!log?.exId || log.slotId === 'ramp')
            continue;
        const ex = byId(log.exId);
        if (!ex)
            continue;
        const row = groups.get(log.exId) ?? {
            exId: log.exId,
            name: ex.name,
            unit: ex.unit ?? 'kg',
            sets: 0,
            perSet: [],
            topWeight: null,
            topReps: null,
            maxReps: null,
            volume: 0
        };
        row.sets += 1;
        const weight = typeof log.weightKg === 'number' && log.weightKg > 0 ? log.weightKg : null;
        const reps = typeof log.reps === 'number' ? log.reps : null;
        if (weight !== null && reps !== null) {
            row.volume += weight * reps * (ex.unit === '每手kg' ? 2 : 1);
            if (row.topWeight === null || weight > row.topWeight || (weight === row.topWeight && reps > row.topReps))
                [row.topWeight, row.topReps] = [weight, reps];
        }
        if (reps !== null && (row.maxReps === null || reps > row.maxReps))
            row.maxReps = reps;
        if (row.perSet.length < 10)
            row.perSet.push(setText(log, row.unit));
        groups.set(log.exId, row);
    }
    return [...groups.values()]
        .sort((a, b) => b.volume - a.volume || b.sets - a.sets)
        .slice(0, 8)
        .map((row) => ({
            name: row.name,
            sets: row.sets,
            top: row.topWeight !== null
                ? `${fmtLoad(row.topWeight, row.unit)} × ${row.topReps}`
                : row.maxReps !== null ? `自重 × ${row.maxReps}` : '—',
            perSet: row.perSet,
            volumeKg: Math.round(row.volume)
        }));
}

function recentSummary(state) {
    const today = todayIso();
    const since = addDaysIso(today, -6);
    const byDate = new Map();
    for (const log of state.setLogs ?? []) {
        if (!log.date || log.date < since || log.date > today || log.slotId === 'ramp')
            continue;
        byDate.set(log.date, [...(byDate.get(log.date) ?? []), log]);
    }
    return [...byDate.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, logs]) => {
            const lifts = actualsOf(logs);
            return {
                date,
                sets: logs.length,
                volume: lifts.reduce((n, lift) => n + lift.volumeKg, 0),
                lifts
            };
        });
}

export function buildCoachContext(state, text = '') {
    const today = todayIso();
    const profile = state.profile ?? {};
    const sheet = (state.sheets ?? []).find((s) => s.date === today) ?? null;
    // 记录页手记的组没有 sheetId / slotId，不能只按 sheet 过滤；今天所有按组记录都算。
    const todayLogs = (state.setLogs ?? []).filter((l) => l.date === today);
    const loggedSlots = new Set(todayLogs.map((l) => l.slotId).filter(Boolean));
    const loggedExIds = new Set(todayLogs.map((l) => l.exId).filter(Boolean));
    const actual = actualsOf(todayLogs);

    const week = state.weekPlan;
    const days = week
        ? weekDates(week.weekStart).map((date) => {
            const day = week.days?.[date];
            return {
                date,
                weekday: weekdayName(weekdayOf(date)),
                role: day?.role ?? '休息',
                focus: clip(day?.focus, 40),
                cardioMin: day?.cardioMin ?? 0,
                exercises: (day?.exerciseIds ?? []).map((id) => byId(id)?.name).filter(Boolean)
            };
        })
        : [];

    const mentioned = exercisesOf(text).slice(0, 2).map((id) => byId(id));
    const todayLifts = sheet
        ? sheet.slots
            .filter((s) => s.kind !== 'warmupGeneral' && s.kind !== 'warmupMobility' && s.kind !== 'cooldown')
            .slice(0, 4)
            .map((s) => byId(s.exId))
            .filter(Boolean)
        : [];
    const focusExercises = (mentioned.length ? mentioned : todayLifts).slice(0, 2);

    const context = {
        date: today,
        profile: {
            sex: profile.sex,
            age: profile.age,
            heightCm: profile.heightCm,
            weightKg: profile.weightKg,
            bodyFatPct: profile.bodyFatPct,
            goal: profile.goal
                ? {
                    kindKey: profile.goal.kindKey,
                    headline: clip(profile.goal.headline, 80),
                    priorityAreas: profile.goal.priorityAreas,
                    weeks: profile.goal.weeks
                }
                : null,
            noCardio: Boolean(profile.noCardio),
            homeOnly: Boolean(profile.homeOnly),
            sessionMinutes: profile.sessionMinutes,
            weekdays: profile.weekdays,
            injuries: (profile.injuries ?? []).map((i) => ({
                area: INJURY_LABELS[i.area] ?? i.area,
                side: i.side,
                triggers: clip(i.triggers, 80)
            })),
            avoidNames: profile.avoidNames ?? [],
            // 用户自己收藏/点进周计划的动作：排计划时要看得见，别让他再重复报一遍
            favorites: (state.favorites ?? []).map((id) => byId(id)?.name).filter(Boolean).slice(0, 60),
            method: profile.method ?? null,
            methodPicks: (profile.methodPicks ?? []).map((id) => byId(id)?.name).filter(Boolean).slice(0, 30)
        },
        week: week ? { weekStart: week.weekStart, days } : null,
        // today.slots 是「计划」，today.actual 才是「用户实际按组记下的」。
        // 两个字段分开写，模型才不会把建议重量当成用户完成的重量。
        today: sheet || actual.length
            ? {
                focus: clip(sheet?.focus, 40),
                budgetMinutes: sheet?.budgetMinutes ?? null,
                flags: (sheet?.flags ?? []).slice(0, 4).map((x) => clip(x, 80)),
                slots: (sheet?.slots ?? [])
                    .filter((s) => s.kind !== 'cooldown' && s.kind !== 'ramp')
                    .slice(0, 10)
                    .map((s) => ({
                        name: s.name,
                        kind: s.kind,
                        sets: s.sets,
                        planReps: s.setPlan?.[0]?.reps ?? null,
                        planWeightKg: s.setPlan?.[0]?.weightKg ?? null,
                        done: loggedSlots.has(s.id) || (s.exId ? loggedExIds.has(s.exId) : false)
                    })),
                actual
            }
            : null,
        recent: recentSummary(state),
        weight: (state.measureLogs ?? []).slice(-3).map((m) => ({ date: m.date, weightKg: m.weightKg, waistCm: m.waistCm })),
        focusExercises: focusExercises.map(exerciseBrief).filter(Boolean),
        answerRules: [
            '判断用户实际用了多重、做了几次时，只引用 today.actual 和 recent[].lifts；那是用户按组记下的真实数据。',
            'today.slots 里的 planWeightKg / planReps 只是 App 的建议计划，不是用户完成的重量和次数，绝不能当成他做了这么重。',
            'today.actual 里没有的动作，就说没看到记录，不要拿计划里的动作或计划重量代替。',
            '用户指出你记错重量或动作时，先承认，再按 today.actual 复述正确数字，不要辩解。'
        ]
    };

    let json = JSON.stringify(context);
    if (NUTRITION_RE.test(text)) {
        // 热量类问题：只留档案、摄入、消耗，训练计划全部拿掉，避免答什么都扯回今日训练
        const targets = dietTargets(profile);
        const dayMeals = (state.mealLogs ?? []).filter((m) => m.date === today);
        const intakeKcal = dayMeals.reduce((n, m) => n + (Number(m.kcal) || 0), 0);
        const burn = burnOf({
            activities: state.activityLogs ?? [],
            setLogs: state.setLogs ?? [],
            sheetMinutes: sheet?.budgetMinutes ?? null,
            weightKg: profile.weightKg ?? null,
            date: today
        });
        context.energy = {
            targetKcal: targets.target,
            maintainRange: targets.maintain,
            floorKcal: targets.floor,
            proteinG: targets.protein,
            intakeKcal: intakeKcal || null,
            burnKcal: burn.kcal || null,
            mealsLogged: dayMeals.length
        };
        context.answerRules = [
            '问的是热量/饮食：先说明日常代谢和日常活动量很难估（公式误差 ±10–15%），再给一个区间，不要给单点数字。',
            '运动消耗只算运动本身，不含基础代谢和日常走动，回答里要点明这一点。',
            '不要主动点评今天的训练安排。'
        ];
        delete context.week;
        delete context.today;
        context.focusExercises = [];
        json = JSON.stringify(context);
    }
    if (json.length > 11000) {
        // 超长时先丢最近记录和体重，保留档案、本周、今天和动作要点
        delete context.recent;
        delete context.weight;
        json = JSON.stringify(context);
    }
    if (json.length > 11000 && context.week) {
        context.week.days = context.week.days.map((d) => ({ ...d, exercises: d.exercises.slice(0, 4) }));
        json = JSON.stringify(context);
    }
    return json.slice(0, 11800);
}
