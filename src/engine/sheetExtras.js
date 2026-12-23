import { byId } from './exercises.js';
import { buildSheet } from './day.js';

/**
 * 把「本次训练」里点了、但今天这张表上还没有的动作接在表尾。
 * 只加行、不重建：重建会换 slotId，已经记过的组就找不到家了。
 */
export function withPickedExtras(sheet, pickedIds, profile, logs, acts, today) {
    if (!sheet || !pickedIds?.length)
        return sheet;
    const have = new Set(sheet.slots.map((s) => s.exId).filter(Boolean));
    const missing = [...new Set(pickedIds)].filter((id) => !have.has(id) && byId(id));
    if (!missing.length)
        return sheet;
    const filler = buildSheet(profile, null, { totalMinutes: null, wantArea: null, wantAreas: [], direct: true }, logs, today, {
        picked: missing,
        acts,
        skipped: []
    });
    const extras = filler.slots
        .filter((s) => s.exId && s.kind !== 'warmupGeneral' && s.kind !== 'warmupMobility' && s.kind !== 'cooldown')
        .map((s) => ({ ...s, id: `extra-${s.exId}` }));
    if (!extras.length)
        return sheet;
    // 插在「放松」前面：拉伸还是留在最后一行
    const cool = sheet.slots.findIndex((s) => s.kind === 'cooldown');
    const slots = cool < 0
        ? [...sheet.slots, ...extras]
        : [...sheet.slots.slice(0, cool), ...extras, ...sheet.slots.slice(cool)];
    // 有氧/器械不符这类「为什么没排进来」的说明也带上，执行页能点开看
    const flags = [...new Set([...(sheet.flags ?? []), ...(filler.flags ?? [])])];
    return { ...sheet, slots, flags };
}

/** 取消勾选的动作：只撤掉它自己补进来的那几行，框架原有的行不动 */
export function withoutUnpickedExtras(sheet, pickedIds) {
    const keep = new Set(pickedIds);
    const slots = sheet.slots.filter((s) => !String(s.id).startsWith('extra-') || keep.has(s.exId));
    return slots.length === sheet.slots.length ? sheet : { ...sheet, slots };
}

/**
 * 改完某一天后，把「这次新加、但今天的表上还没有」的动作补进今天的表。
 * 今天已经记过组时 patchTodaySheet 不会重建表，这一步保证新动作仍然能在训练页看到。
 */
export function appendDayExtrasToToday(state, beforeWeekPlan, date, day, today) {
    if (date !== today)
        return state;
    const sheet = state.sheets?.find((s) => s.date === today) ?? null;
    if (!sheet)
        return state;
    const beforeIds = new Set(beforeWeekPlan?.days?.[date]?.exerciseIds ?? []);
    const added = [...new Set(day?.exerciseIds ?? [])].filter((id) => !beforeIds.has(id));
    if (!added.length)
        return state;
    const nextSheet = withPickedExtras(sheet, added, state.profile, state.setLogs, state.activityLogs, today);
    if (nextSheet === sheet)
        return state;
    return { ...state, sheets: state.sheets.map((s) => (s.date === today ? nextSheet : s)) };
}
