import { INJURY_LABELS } from '../types.js';
import { byId } from '../engine/exercises.js';
import { buildFramework } from '../engine/week.js';
import { buildWeekPlan, fwForWeek, mondayOf, weekDates } from '../engine/weekplan.js';
import { buildSheet } from '../engine/day.js';
import { todayIso, uid, weekdayOf } from '../engine/time.js';
import { weekdayName } from '../engine/goals.js';
import { SLOT_LABELS } from './meal.js';

/**
 * 动作层：所有“说一句话就改东西”的落地都在这里。
 * 纯函数：传入 state + actions，返回新 state；预览和真正应用走同一条路径。
 * 模型永远不直接写 state，只产出 action，由这里校验和执行。
 */

function uniq(list) {
    return [...new Set(list)];
}

function isCardioEx(id) {
    return byId(id)?.pattern === 'cardio';
}

function isCardioSlot(slot) {
    return slot.kind === 'cardio' || byId(slot.exId)?.pattern === 'cardio';
}

function namesOf(ids = []) {
    return ids.map((id) => byId(id)?.name).filter(Boolean);
}

function mainOf(ids = []) {
    return ids.map(byId).find((ex) => ex && (ex.heavy || ex.kind === 'compound'))?.id ?? null;
}

function cleanIds(ids = []) {
    return uniq(ids.filter((id) => byId(id)));
}

function scopeOf(action, opts) {
    // 预览/落地时以界面上选的范围为准（默认长期）；没有界面的调用（比如手动编辑某天）
    // 才回落到动作自己的 scope，setDay 这种仍然只改本周。
    if (opts?.scope)
        return opts.scope;
    return action.scope ?? 'week';
}

/** 某一天按一个部位重新排：复用 buildFramework，保证伤病、器械、避让、目标优先级都一致 */
export function dayPlanForArea(profile, area, favorites = []) {
    if (!profile || !area || area === '休息')
        return null;
    const weekday = 1;
    const temp = {
        ...profile,
        weekdays: [weekday],
        dayAreas: { [String(weekday)]: area }
    };
    const fw = buildFramework(temp, profile.goal ?? null, null, favorites);
    const day = fw.days?.[0];
    if (!day)
        return null;
    return { ...day, weekday };
}

function patchWeekCardio(weekPlan, framework, value) {
    const days = { ...weekPlan.days };
    for (const date of weekDates(weekPlan.weekStart)) {
        const day = days[date];
        const weekday = weekdayOf(date);
        const fwDay = framework?.days?.find((d) => d.weekday === weekday) ?? null;
        if (value === 'off') {
            if (!day)
                continue;
            const ids = (day.exerciseIds ?? []).filter((id) => !isCardioEx(id));
            days[date] = ids.length
                ? {
                    ...day,
                    exerciseIds: ids,
                    cardioMin: 0,
                    mainLiftId: day.mainLiftId && !isCardioEx(day.mainLiftId) ? day.mainLiftId : mainOf(ids)
                }
                : null;
        }
        else {
            if (!fwDay)
                continue;
            if (!day) {
                days[date] = { ...fwDay, exerciseIds: [...fwDay.exerciseIds], substitutions: [...(fwDay.substitutions ?? [])] };
                continue;
            }
            const cardioIds = (fwDay.exerciseIds ?? []).filter(isCardioEx);
            const ids = cleanIds([...(day.exerciseIds ?? []), ...cardioIds]);
            days[date] = {
                ...day,
                exerciseIds: ids,
                cardioMin: fwDay.cardioMin,
                mainLiftId: day.mainLiftId ?? mainOf(ids)
            };
        }
    }
    return { ...weekPlan, days };
}

function patchTodaySheet(before, after, actions, touchesToday) {
    const today = todayIso();
    const old = before.sheets?.find((s) => s.date === today) ?? null;
    if (!old)
        return before.sheets;
    const logs = (before.setLogs ?? []).filter((l) => l.sheetId === old.id);
    const loggedSlots = new Set(logs.map((l) => l.slotId));
    const cardioOff = actions.some((a) => a.kind === 'cardio' && a.value === 'off');
    let sheet = old;

    if (cardioOff) {
        const slots = sheet.slots.filter((s) => !(isCardioSlot(s) && !loggedSlots.has(s.id)));
        if (slots.length !== sheet.slots.length)
            sheet = { ...sheet, slots };
    }

    // 今天已经记过组就不重建：换 sheetId 会让上午记的组找不到家。
    // 只有改到今天这一天、或改到档案/整周有氧时才需要动今天的表。
    if (!logs.length && touchesToday && after.framework && after.weekPlan) {
        const rebuilt = buildSheet(after.profile, fwForWeek(after.framework, after.weekPlan), old.input, before.setLogs, today, {
            overrides: old.overrides,
            picked: before.pickedDate === today ? before.picked : [],
            acts: after.activityLogs,
            skipped: []
        });
        sheet = cardioOff
            ? { ...rebuilt, slots: rebuilt.slots.filter((s) => !isCardioSlot(s)) }
            : rebuilt;
    }

    return (before.sheets ?? []).map((s) => (s.date === today ? sheet : s));
}

/**
 * 应用一组动作。
 * @param {object} state
 * @param {Array} actions
 * @param {{scope?: 'week'|'longterm'}} [opts]
 */
export function applyCoachActions(state, actions = [], opts = {}) {
    let profile = state.profile;
    let framework = state.framework;
    let weekPlan = state.weekPlan;
    let sheets = state.sheets;
    let activityLogs = state.activityLogs ?? [];
    let measureLogs = state.measureLogs ?? [];
    let mealLogs = state.mealLogs ?? [];

    let profileChanged = false;
    let planChanged = false;
    let weekCardio = null;
    const dayEdits = [];
    let touchesToday = false;

    const ensureProfile = () => {
        if (profile === state.profile) {
            profile = {
                ...state.profile,
                injuries: [...(state.profile.injuries ?? [])],
                avoidNames: [...(state.profile.avoidNames ?? [])],
                dayAreas: { ...(state.profile.dayAreas ?? {}) }
            };
        }
        return profile;
    };

    for (const raw of actions) {
        const action = raw;
        const scope = scopeOf(action, opts);
        switch (action.kind) {
            case 'cardio': {
                planChanged = true;
                if (scope === 'longterm') {
                    const p = ensureProfile();
                    p.noCardio = action.value === 'off';
                    profileChanged = true;
                }
                else {
                    weekCardio = action.value;
                }
                break;
            }
            case 'avoid': {
                const p = ensureProfile();
                p.avoidNames = uniq([...p.avoidNames, ...action.names]);
                profileChanged = true;
                break;
            }
            case 'injury': {
                const p = ensureProfile();
                const i = p.injuries.findIndex((x) => x.area === action.area);
                const entry = { area: action.area, side: action.side ?? null, triggers: action.triggers ?? '' };
                if (i >= 0)
                    p.injuries[i] = { ...p.injuries[i], ...entry };
                else
                    p.injuries.push(entry);
                p.injuriesAnswered = true;
                profileChanged = true;
                break;
            }
            case 'heal': {
                const p = ensureProfile();
                p.injuries = p.injuries.filter((x) => x.area !== action.area);
                p.injuriesAnswered = true;
                profileChanged = true;
                break;
            }
            case 'gym': {
                const p = ensureProfile();
                p.homeOnly = action.value === 'home';
                p.commercialGym = action.value !== 'home';
                profileChanged = true;
                break;
            }
            case 'dayArea': {
                const weekday = weekdayOf(action.date);
                if (scope === 'longterm') {
                    const p = ensureProfile();
                    p.dayAreas = { ...p.dayAreas, [String(weekday)]: action.area };
                    // 「以后周一练背」如果周一原本不是训练日，要把它加回训练日
                    const days = p.weekdays ?? [1, 2, 3, 4];
                    if (!days.includes(weekday))
                        p.weekdays = [...days, weekday].sort((a, b) => a - b);
                    profileChanged = true;
                }
                else {
                    dayEdits.push({ date: action.date, area: action.area });
                }
                planChanged = true;
                break;
            }
            case 'restDay': {
                const weekday = weekdayOf(action.date);
                if (scope === 'longterm') {
                    // 「以后周一休息」= 把周一从训练日里拿掉，不再逼它排一个部位
                    const p = ensureProfile();
                    const days = p.weekdays ?? [1, 2, 3, 4];
                    p.weekdays = days.filter((d) => d !== weekday);
                    if (p.dayAreas && p.dayAreas[String(weekday)] !== undefined) {
                        const nextAreas = { ...p.dayAreas };
                        delete nextAreas[String(weekday)];
                        p.dayAreas = nextAreas;
                    }
                    profileChanged = true;
                }
                else {
                    dayEdits.push({ date: action.date, day: null });
                }
                planChanged = true;
                break;
            }
            case 'setDay': {
                dayEdits.push({ date: action.date, day: action.day });
                planChanged = true;
                break;
            }
            case 'activity': {
                activityLogs = [
                    ...activityLogs,
                    {
                        id: uid('act'),
                        date: action.date,
                        name: action.name,
                        minutes: action.minutes ?? 0,
                        kind: action.activityKind ?? 'other',
                        feel: action.feel ?? null,
                        areas: action.areas ?? [],
                        exIds: action.exIds ?? [],
                        note: '',
                        ts: new Date().toISOString()
                    }
                ];
                break;
            }
            case 'measure': {
                measureLogs = [
                    ...measureLogs.filter((x) => x.date !== action.date),
                    { id: uid('measure'), date: action.date, weightKg: action.weightKg ?? null, waistCm: action.waistCm ?? null, note: '' }
                ].sort((a, b) => a.date.localeCompare(b.date));
                break;
            }
            case 'meal': {
                for (const item of action.items ?? []) {
                    mealLogs = [
                        ...mealLogs,
                        {
                            id: uid('meal'),
                            date: action.date,
                            name: item.name,
                            note: item.note ?? '',
                            slot: action.slot,
                            kcal: item.kcal ?? null,
                            proteinG: item.proteinG ?? null,
                            carbsG: item.carbsG ?? null,
                            fatG: item.fatG ?? null,
                            sugarG: item.sugarG ?? null,
                            sodiumMg: item.sodiumMg ?? null,
                            ts: new Date().toISOString()
                        }
                    ];
                }
                break;
            }
            default:
                break;
        }
    }

    if (profileChanged && framework) {
        const goal = profile.goal ?? framework.goal ?? null;
        framework = buildFramework(profile, goal, { id: framework.id, startDate: framework.startDate }, state.favorites ?? []);
        const start = weekPlan?.weekStart ?? mondayOf(todayIso());
        weekPlan = buildWeekPlan(framework, start);
    }

    if (weekCardio && !weekPlan && framework)
        weekPlan = buildWeekPlan(framework, mondayOf(todayIso()));
    if (weekCardio && weekPlan)
        weekPlan = patchWeekCardio(weekPlan, framework, weekCardio);

    if (dayEdits.length) {
        let base = weekPlan;
        // 没有周框架（「直接开始使用」）也要能改某一天：先铺一张只有日期键的空计划。
        if (!base)
            base = buildWeekPlan(framework, mondayOf(todayIso()));
        if (base) {
            const days = { ...base.days };
            for (const edit of dayEdits) {
                if (edit.area !== undefined) {
                    const planned = dayPlanForArea(profile, edit.area, state.favorites ?? []);
                    if (!planned)
                        continue;
                    const old = days[edit.date];
                    days[edit.date] = {
                        ...planned,
                        weekday: weekdayOf(edit.date),
                        // 这周已经手动把有氧设成 0 的，不改部位时又把有氧带回来
                        cardioMin: old && old.cardioMin === 0 ? 0 : planned.cardioMin
                    };
                }
                else {
                    days[edit.date] = edit.day;
                }
                if (edit.date === todayIso())
                    touchesToday = true;
            }
            weekPlan = { ...base, days };
        }
    }

    if (profileChanged || weekCardio)
        touchesToday = true;

    if (planChanged && touchesToday && sheets)
        sheets = patchTodaySheet({ ...state, profile, framework, weekPlan, activityLogs }, { profile, framework, weekPlan, activityLogs }, actions, touchesToday);

    return {
        ...state,
        profile,
        framework,
        weekPlan,
        sheets,
        activityLogs,
        measureLogs,
        mealLogs
    };
}

function diffStates(before, after) {
    const lines = [];
    const p0 = before.profile ?? {};
    const p1 = after.profile ?? {};

    if (p0.noCardio !== p1.noCardio)
        lines.push(p1.noCardio ? '档案：以后不排有氧' : '档案：恢复有氧');
    if (p0.homeOnly !== p1.homeOnly)
        lines.push(p1.homeOnly ? '档案：按家里的哑铃和自重排' : '档案：按健身房器械排');

    const in0 = new Set((p0.injuries ?? []).map((i) => i.area));
    const in1 = new Set((p1.injuries ?? []).map((i) => i.area));
    for (const area of in1)
        if (!in0.has(area))
            lines.push(`档案：记下${INJURY_LABELS[area] ?? area}不适`);
    for (const area of in0)
        if (!in1.has(area))
            lines.push(`档案：取消${INJURY_LABELS[area] ?? area}的标记`);

    const av0 = new Set(p0.avoidNames ?? []);
    for (const name of p1.avoidNames ?? [])
        if (!av0.has(name))
            lines.push(`档案：以后不排「${name}」`);

    const oldActs = new Set((before.activityLogs ?? []).map((a) => a.id));
    for (const act of after.activityLogs ?? []) {
        if (oldActs.has(act.id))
            continue;
        const minutes = act.minutes ? ` · ${act.minutes} 分钟` : '';
        lines.push(`记录：${act.date} · ${act.name}${minutes}`);
    }

    const oldMeasures = new Map((before.measureLogs ?? []).map((m) => [m.date, m]));
    for (const m of after.measureLogs ?? []) {
        const old = oldMeasures.get(m.date);
        if (old && old.weightKg === m.weightKg && old.waistCm === m.waistCm)
            continue;
        const bits = [];
        if (m.weightKg !== null && m.weightKg !== undefined)
            bits.push(`${m.weightKg}kg`);
        if (m.waistCm !== null && m.waistCm !== undefined)
            bits.push(`腰围 ${m.waistCm}cm`);
        if (bits.length)
            lines.push(`体重：${m.date} · ${bits.join(' · ')}`);
    }

    const oldMeals = new Set((before.mealLogs ?? []).map((m) => m.id));
    for (const m of after.mealLogs ?? []) {
        if (oldMeals.has(m.id))
            continue;
        const kcal = m.kcal === null || m.kcal === undefined ? '（未计）' : `（约 ${Math.round(m.kcal)} kcal）`;
        lines.push(`饮食：${m.date} · ${SLOT_LABELS[m.slot] ?? '一餐'} · ${m.name}${kcal}`);
    }

    const week = after.weekPlan ?? before.weekPlan;
    if (week) {
        const cardioChanges = [];
        const exerciseChanges = [];
        for (const date of weekDates(week.weekStart)) {
            const a = before.weekPlan?.days?.[date] ?? null;
            const b = week.days?.[date] ?? null;
            if (!a && !b)
                continue;
            const name = weekdayName(weekdayOf(date));
            if (!a && b) {
                lines.push(`${name}：排上 ${namesOf(b.exerciseIds).join('、') || b.role}`);
                continue;
            }
            if (a && !b) {
                lines.push(`${name}：改成休息日`);
                continue;
            }
            if (a.cardioMin !== b.cardioMin)
                cardioChanges.push({ name, from: a.cardioMin, to: b.cardioMin });
            const namesA = namesOf(a.exerciseIds);
            const namesB = namesOf(b.exerciseIds);
            const removed = namesA.filter((x) => !namesB.includes(x));
            const added = namesB.filter((x) => !namesA.includes(x));
            if (removed.length || added.length) {
                const bits = [];
                if (removed.length)
                    bits.push(`去掉 ${removed.join('、')}`);
                if (added.length)
                    bits.push(`加上 ${added.join('、')}`);
                exerciseChanges.push(`${name}：${bits.join('，')}`);
            }
        }
        if (cardioChanges.length) {
            // 四天有氧各占一行会把确认按钮推到屏幕外；合成一行，信息不丢
            if (cardioChanges.every((c) => c.to === 0))
                lines.push(`有氧：${cardioChanges.map((c) => `${c.name} ${c.from}`).join('、')} 分钟 → 0`);
            else
                lines.push(`有氧：${cardioChanges.map((c) => `${c.name} ${c.from}→${c.to}`).join('、')}`);
        }
        lines.push(...exerciseChanges);
    }

    const today = todayIso();
    const oldSheet = before.sheets?.find((s) => s.date === today);
    const newSheet = (after.sheets ?? before.sheets)?.find((s) => s.date === today);
    if (oldSheet && newSheet) {
        const oldCardio = oldSheet.slots.filter(isCardioSlot).length;
        const newCardio = newSheet.slots.filter(isCardioSlot).length;
        if (oldCardio !== newCardio)
            lines.push(`今天的有氧行：${oldCardio} → ${newCardio}`);
        if (oldSheet.slots.length !== newSheet.slots.length && oldCardio === newCardio)
            lines.push(`今天的表：${oldSheet.slots.length} 行 → ${newSheet.slots.length} 行`);
    }

    const capped = lines.slice(0, 12);
    if (lines.length > capped.length)
        capped.push(`还有 ${lines.length - capped.length} 处改动`);
    return capped;
}

function warningsFor(before, after, actions) {
    const warnings = [];
    const goal = before.profile?.goal ?? before.framework?.goal;
    const goalKind = goal?.kindKey;
    const cardioOff = actions.some((a) => a.kind === 'cardio' && a.value === 'off');
    const cardioOn = actions.some((a) => a.kind === 'cardio' && a.value === 'on');

    if (cardioOff) {
        if (goalKind === 'endurance')
            warnings.push('目标是耐力：去掉有氧会明显减少心肺刺激。建议至少保留一次低强度有氧，或把日常步数补上。');
        else if (goalKind === 'lean')
            warnings.push('目标是减脂：有氧省下的缺口要改由饮食和日常步数承担；力量动作和组数不要减。');
        else if (goalKind === 'bulk')
            warnings.push('目标是增肌：去有氧不影响主要刺激，但训练日更容易喘；必要时留 5–10 分钟低强度收尾。');
    }
    if (cardioOn)
        warnings.push('恢复有氧会占掉当天的分钟数，力量动作可能被时间预算挤掉；预览里看清楚再确认。');

    const today = todayIso();
    const sheet = before.sheets?.find((s) => s.date === today);
    // 记录页手记的组没有 sheetId，按日期认才不会漏掉
    const logs = (before.setLogs ?? []).filter((l) => l.date === today);
    const editingDay = actions.some((a) => a.kind === 'setDay' || a.kind === 'dayArea');
    if (sheet && logs.length && (cardioOff || editingDay)) {
        warnings.push(editingDay
            ? `今天已经记过 ${logs.length} 组：已记的组保留，新加的动作会补进今天的表；原有动作的调整从下一张表生效。`
            : `今天已经记过 ${logs.length} 组，今天这张表不重建；改动从下一张表或明天生效。`);
    }

    if (sheet && cardioOff) {
        const loggedCardio = sheet.slots.some((s) => isCardioSlot(s) && logs.some((l) => l.slotId === s.id));
        if (loggedCardio)
            warnings.push('今天已经记过有氧，记录保留；今天这张表里的有氧行不会删。');
    }

    const week = after.weekPlan;
    if (week && (cardioOff || actions.some((a) => a.kind === 'cardio'))) {
        const empties = weekDates(week.weekStart)
            .filter((date) => before.weekPlan?.days?.[date] && !week.days?.[date])
            .map((date) => weekdayName(weekdayOf(date)));
        if (empties.length)
            warnings.push(`${empties.join('、')} 去掉有氧后没有动作，会改成休息日；想练可以手动编辑这天。`);
    }

    if (actions.some((a) => a.kind === 'injury'))
        warnings.push('这不是诊断。如果刺痛持续、夜间痛、发麻或肿胀，先停练并去康复科或运动医学科。');

    for (const action of actions) {
        if (action.kind === 'activity') {
            const same = (before.activityLogs ?? []).some((a) => a.date === action.date && a.name === action.name);
            if (same)
                warnings.push(`${action.date} 已经有一条「${action.name}」的记录，确认后会再追加一条。`);
        }
        if (action.kind === 'measure') {
            const old = (before.measureLogs ?? []).find((m) => m.date === action.date);
            if (old) {
                const bits = [];
                if (old.weightKg)
                    bits.push(`${old.weightKg}kg`);
                if (old.waistCm)
                    bits.push(`腰围 ${old.waistCm}cm`);
                if (bits.length)
                    warnings.push(`${action.date} 已经记过 ${bits.join(' · ')}，确认后会覆盖这一天。`);
            }
        }
        if (action.kind === 'meal') {
            const unknown = (action.items ?? []).filter((i) => i.matched === false).map((i) => i.name);
            if (unknown.length)
                warnings.push(`${unknown.join('、')} 没对上食物表，热量按「未计」处理，不猜数；想算进去就在饮食页手动补。`);
        }
    }

    if (!before.framework && actions.some((a) => a.kind === 'dayArea' || a.kind === 'restDay'))
        warnings.push('你还没有周计划，先让运动页生成一份，才能按天改。');

    return warnings;
}

function labelOf(actions, opts) {
    const titles = [];
    for (const action of actions) {
        const scope = scopeOf(action, opts);
        switch (action.kind) {
            case 'cardio':
                titles.push(action.value === 'off'
                    ? (scope === 'longterm' ? '以后都不排有氧' : '这周不排有氧')
                    : '恢复有氧');
                break;
            case 'avoid':
                titles.push(`不排${action.names.map((n) => `「${n}」`).join('、')}`);
                break;
            case 'injury':
                titles.push(`记下${INJURY_LABELS[action.area] ?? action.area}不适`);
                break;
            case 'heal':
                titles.push(`取消${INJURY_LABELS[action.area] ?? action.area}的标记`);
                break;
            case 'gym':
                titles.push(action.value === 'home' ? '改成家里练' : '改成健身房练');
                break;
            case 'dayArea':
                titles.push(`${scope === 'longterm' ? '以后每' : ''}${weekdayName(weekdayOf(action.date))}改成${action.area}`);
                break;
            case 'restDay':
                titles.push(`${scope === 'longterm' ? '以后每' : ''}${weekdayName(weekdayOf(action.date))}休息`);
                break;
            case 'setDay':
                titles.push(`${weekdayName(weekdayOf(action.date))}的计划`);
                break;
            case 'activity':
                titles.push('记一次训练');
                break;
            case 'measure':
                titles.push(action.weightKg != null ? '记体重' : '记腰围');
                break;
            case 'meal':
                titles.push('记一餐');
                break;
            default:
                break;
        }
    }
    const list = uniq(titles);
    // 一次改好几天时，按钮上不再堆七个「周X改成…」
    if (list.length > 3)
        return `改 ${list.length} 处`;
    return list.join(' · ') || '调整计划';
}

/**
 * 预览：和 apply 走同一条路径，返回将要改什么、要注意什么。
 * 不返回 next，确认时再算一次，避免两次随机 id 不一致。
 */
export function previewCoachActions(state, actions, opts = {}) {
    const next = applyCoachActions(state, actions, opts);
    const lines = diffStates(state, next);
    const warnings = warningsFor(state, next, actions);
    if (!lines.length && !warnings.length)
        warnings.push('按现在的计划，这句话不会产生变化。');
    return {
        label: labelOf(actions, opts),
        lines,
        warnings,
        changed: lines.length > 0,
        emptyPlan: !state.framework && actions.some((a) => a.kind === 'dayArea' || a.kind === 'restDay' || a.kind === 'setDay')
    };
}


