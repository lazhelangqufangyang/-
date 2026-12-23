/**
 * 运动消耗估算：只算「运动本身」，不含基础代谢和日常活动。
 *
 * 数据来源都是应用里已有的：手记的运动有种类和分钟数，按组记的力量用
 * 「计划分钟数」或「组数 × 每组 40 秒（含组间休息）」折算时长。
 * MET 取常见公开区间的中值，误差 15–20%，所以界面上永远写成「约」。
 */

/** 每类运动的 MET（代谢当量），取常见公开区间的中值 */
const MET = {
    cardio: 8.3,
    walk: 4.3,
    sport: 6.0,
    lift: 3.5,
    other: 4.0
};
/** 按运动名细分的 MET（Compendium of Physical Activities 常见区间取中值）；没列到的走 MET.sport */
const SPORT_MET = {
    篮球: 6.5,
    足球: 7.0,
    网球: 7.5,
    羽毛球: 5.5,
    乒乓球: 4.0,
    排球: 5.0,
    游泳: 6.0,
    '跑步 / 慢跑': 8.3,
    '快走 / 散步': 4.3,
    '太极 / 八段锦': 3.0,
    '爬山 / 徒步': 6.0,
    骑行: 6.8,
    '搏击 / 拳击': 5.5
};
function metFor(a) {
    if (SPORT_MET[a.name] != null)
        return SPORT_MET[a.name];
    if (a.kind === 'walk')
        return MET.walk;
    if (a.kind === 'cardio')
        return MET.cardio;
    return MET[a.kind] ?? MET.other;
}

/** 没有计划分钟数时，一组按 40 秒（含组间休息）折算 */
const SEC_PER_SET = 40;

/**
 * @param {{activities?: Array, setLogs?: Array, sheetMinutes?: number|null, weightKg?: number|null, date: string}} input
 * @returns {{kcal: number, minutes: number, hasData: boolean, partial: boolean}} 体重缺失时 kcal 为 0
 */
export function burnOf({ activities = [], setLogs = [], sheetMinutes = null, weightKg = null, date }) {
    const dayActs = activities.filter((a) => a.date === date);
    const daySets = setLogs.filter((l) => l.date === date);
    const weight = typeof weightKg === 'number' && weightKg > 0 ? weightKg : null;

    let minutes = 0;
    let kcal = 0;
    let partial = false;

    // 手记的运动：按种类和分钟数直接算
    for (const a of dayActs) {
        const min = Number(a.minutes) || 0;
        if (min <= 0) {
            partial = true;
            continue;
        }
        minutes += min;
        if (weight)
            kcal += metFor(a) * weight * (min / 60);
    }

    // 按组记的力量：有当天计划的分钟数就用它，没有按组数折算
    if (daySets.length) {
        const planned = typeof sheetMinutes === 'number' && sheetMinutes > 0 ? sheetMinutes : null;
        const strengthMin = planned ?? (daySets.length * SEC_PER_SET) / 60;
        minutes += strengthMin;
        if (weight)
            kcal += MET.lift * weight * (strengthMin / 60);
    }

    if (!weight && (dayActs.length || daySets.length))
        partial = true;

    return {
        kcal: Math.round(kcal),
        minutes: Math.round(minutes),
        hasData: Boolean(dayActs.length || daySets.length),
        partial
    };
}

/** 一句话文案：运动消耗只写「约」，并明确不含基础代谢 */
export function burnLabel(burn) {
    if (!burn.hasData)
        return '今天还没有运动记录';
    if (!burn.kcal)
        return burn.partial ? '填了体重才能估消耗' : '今天还没有运动记录';
    return `约 ${burn.kcal} kcal · ${burn.minutes} 分钟`;
}
