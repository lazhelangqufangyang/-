import { setDayExercises } from './weekplan.js';
import { withPickedExtras } from './sheetExtras.js';

/**
 * 旧版本只在表里把动作标成 skipped，首页却还会从周计划把它补出来，
 * 再点「加进今天」也因为同 exId 的行还在而加不进去。读到这种旧存档时就地修一次：
 * 把被标 skipped 的动作从这张表和这一天的周计划里真正删掉，同时清掉今天的已选标记。
 */
export function repairLegacySkipped(state) {
    if (!Array.isArray(state.sheets) || !state.sheets.some((s) => Array.isArray(s.skipped) && s.skipped.length))
        return state;
    let weekPlan = state.weekPlan;
    const pickedOut = new Set();
    let changed = false;
    const sheets = state.sheets.map((sheet) => {
        const skipIds = new Set(Array.isArray(sheet.skipped) ? sheet.skipped : []);
        if (!skipIds.size)
            return sheet;
        const skippedEx = new Set();
        for (const slot of sheet.slots) {
            if (skipIds.has(slot.id) && slot.exId)
                skippedEx.add(slot.exId);
        }
        if (!skippedEx.size)
            return sheet;
        changed = true;
        const gone = new Set(sheet.slots.filter((s) => skippedEx.has(s.exId)).map((s) => s.id));
        const overrides = { ...(sheet.overrides ?? {}) };
        for (const id of gone)
            delete overrides[id];
        if (sheet.date === state.pickedDate) {
            for (const id of skippedEx)
                pickedOut.add(id);
        }
        if (weekPlan?.days && sheet.date in weekPlan.days) {
            const ids = (weekPlan.days[sheet.date]?.exerciseIds ?? []).filter((id) => !skippedEx.has(id));
            weekPlan = setDayExercises(weekPlan, sheet.date, ids);
        }
        return {
            ...sheet,
            slots: sheet.slots.filter((s) => !skippedEx.has(s.exId)),
            skipped: (sheet.skipped ?? []).filter((id) => {
                const slot = sheet.slots.find((s) => s.id === id);
                return !slot || !skippedEx.has(slot.exId);
            }),
            overrides
        };
    });
    if (!changed)
        return state;
    const picked = pickedOut.size ? state.picked.filter((id) => !pickedOut.has(id)) : state.picked;
    return { ...state, weekPlan, sheets, picked };
}

/**
 * 把某个动作从某一天彻底拿掉：
 * - 周计划里这一天去掉它（首页的动作牌从这里读）；
 * - 那天的执行表去掉对应行，不能只标 skipped —— 首页会把 skipped 的行再从周计划补回来，
 *   而且表里还留着同 exId 的行时，后面再点「加进今天」会被当成已经加过；
 * - 也还在「今天」的已选动作里就一并清掉，才能重新加回来；
 * - 历史记录（setLogs）保持不动。
 */
export function removeExerciseFromDay(state, date, exId, onlySlotId = null) {
    const sheet = state.sheets.find((x) => x.date === date) ?? null;
    const removed = new Set();
    if (sheet) {
        if (onlySlotId && sheet.slots.some((x) => x.id === onlySlotId))
            removed.add(onlySlotId);
        if (exId) {
            for (const slot of sheet.slots) {
                if (slot.exId === exId)
                    removed.add(slot.id);
            }
        }
    }
    let sheets = state.sheets;
    if (removed.size) {
        sheets = state.sheets.map((x) => {
            if (x.date !== date)
                return x;
            const slots = x.slots.filter((slot) => !removed.has(slot.id));
            const overrides = { ...(x.overrides ?? {}) };
            for (const id of removed)
                delete overrides[id];
            return {
                ...x,
                slots,
                skipped: (x.skipped ?? []).filter((id) => !removed.has(id)),
                overrides
            };
        });
    }
    let weekPlan = state.weekPlan;
    if (exId && weekPlan?.days && date in weekPlan.days) {
        const ids = (weekPlan.days[date]?.exerciseIds ?? []).filter((id) => id !== exId);
        weekPlan = setDayExercises(weekPlan, date, ids);
    }
    const picked = exId && state.pickedDate === date
        ? state.picked.filter((id) => id !== exId)
        : state.picked;
    return { ...state, sheets, weekPlan, picked };
}

/**
 * 今天已经记过组、不能整张重建时，把调整后的今日动作同步进这张表：
 * 去掉被删的动作，把新加的动作补进来；已记的组不受影响。
 */
export function alignTodaySheet(sheet, removedIds, addedIds, state, today) {
    if (!removedIds.length && !addedIds.length)
        return sheet;
    const removed = new Set(removedIds);
    let next = sheet;
    if (removed.size) {
        const gone = new Set(next.slots.filter((s) => removed.has(s.exId)).map((s) => s.id));
        if (gone.size) {
            const overrides = { ...(next.overrides ?? {}) };
            for (const id of gone)
                delete overrides[id];
            next = {
                ...next,
                slots: next.slots.filter((s) => !gone.has(s.id)),
                skipped: (next.skipped ?? []).filter((id) => !gone.has(id)),
                overrides
            };
        }
    }
    if (addedIds.length)
        next = withPickedExtras(next, addedIds, state.profile, state.setLogs, state.activityLogs, today);
    return next;
}

/** 按这一天动作清单的顺序重排执行表里的动作行，热身和放松留在原来的位置 */
function orderSlotsByDay(sheet, ids) {
    const order = new Map(ids.map((id, i) => [id, i]));
    const actionSlots = sheet.slots.filter((s) => order.has(s.exId));
    if (actionSlots.length < 2)
        return sheet;
    const sorted = [...actionSlots].sort((a, b) => order.get(a.exId) - order.get(b.exId));
    let pick = 0;
    let changed = false;
    const slots = sheet.slots.map((s) => {
        if (!order.has(s.exId))
            return s;
        const next = sorted[pick++];
        if (next !== s)
            changed = true;
        return next;
    });
    return changed ? { ...sheet, slots } : sheet;
}

/**
 * 调整页改完今天这一天后，把今日执行表同步过去。
 * 没记过组就丢掉旧表，进运动页时会按新清单重排；记过组则只增删行，保住已记的组。
 * 同时清掉被删动作的「今天已选」标记，之后才能重新加回来。
 */
export function syncTodayAfterDayEdit(state, date, beforeIds, afterIds, today) {
    if (date !== today)
        return state;
    const removed = beforeIds.filter((id) => !afterIds.includes(id));
    const added = afterIds.filter((id) => !beforeIds.includes(id));
    const sheet = state.sheets.find((x) => x.date === today) ?? null;
    const picked = removed.length && state.pickedDate === today
        ? state.picked.filter((id) => !removed.includes(id))
        : state.picked;
    if (!sheet)
        return picked === state.picked ? state : { ...state, picked };
    const logged = state.setLogs.some((l) => l.sheetId === sheet.id);
    if (!logged) {
        const sheets = state.sheets.filter((x) => x.date !== today);
        return { ...state, sheets, picked };
    }
    let next = sheet;
    if (removed.length || added.length)
        next = alignTodaySheet(next, removed, added, state, today);
    next = orderSlotsByDay(next, afterIds);
    if (next === sheet)
        return picked === state.picked ? state : { ...state, picked };
    return {
        ...state,
        sheets: state.sheets.map((x) => (x.date === today ? next : x)),
        picked
    };
}
