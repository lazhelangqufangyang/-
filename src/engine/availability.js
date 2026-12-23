import { defaultWeekdaysFor, methodOf } from './splits.js';

/**
 * 「可运动时间」这一问如果跳过，就按目标挑一个默认节奏。
 *
 * 依据沿用项目里已有的处方口径：
 * - 增肌 / 塑形：每个肌群每周尽量刺激两次；选了三分化（推拉腿）就排满 6 天，其余方式按自己的天数；
 * - 减脂 / 耐力：有氧每周 150–300 分钟中等强度，活动途径按 5 天 × 45 分钟给到 225 分钟；
 * - 功能恢复：低强度起步，每周 3 天 × 30 分钟；
 * - 健康体适能：每周 5 天 × 45 分钟（≥150 分钟）；
 * - 同时选了力量和有氧：一周 5 天交替，力量日与活动日各留出恢复；
 * - 无论哪个目标，最终天数都不超出所选训练方式能承载的范围。
 *
 * 这里只负责给出建议值，不写档案；界面确认跳过或引擎需要默认时再取用。
 */
const HYPERTROPHY = new Set(['aesthetics', 'bulk', 'shape', 'glute_legs', 'chest', 'shoulders']);
const GYM_MINUTES = { rehab: 30, fitness: 45, health: 45, unknown: 45, lean: 60, endurance: 60, performance: 60 };
const ACTIVITY_MINUTES = { rehab: 30, fitness: 45, health: 45, unknown: 45 };
const ACTIVITY_DAYS = { rehab: 3, fitness: 5, lean: 5, endurance: 5, performance: 4, health: 4, unknown: 4 };
const GOAL_LABELS = {
    aesthetics: '健美 / 塑形',
    lean: '减脂',
    bulk: '增肌',
    strength: '功能性力量',
    shape: '穿衣有型',
    glute_legs: '臀腿优先',
    chest: '胸肌优先',
    shoulders: '肩部优先',
    endurance: '耐力 / 心肺',
    health: '健康习惯',
    performance: '运动表现',
    rehab: '功能恢复 / 关节养护',
    fitness: '健康体适能',
    unknown: '规律训练'
};

/** 兼容只存了 `path` 的老档案：没有 paths 时按健身房处理，跟 buildFramework 原来的兜底一致。 */
function pathIdsOf(p) {
    if (Array.isArray(p?.paths) && p.paths.length)
        return p.paths.filter((x) => typeof x === 'string');
    if (typeof p?.path === 'string' && p.path)
        return [p.path];
    return ['gym'];
}

function isGymPath(id) {
    return id === 'gym' || id === 'home';
}

export function goalLabelOf(goal) {
    const key = typeof goal === 'string' ? goal : goal?.kindKey;
    return GOAL_LABELS[key] ?? '你的目标';
}

/**
 * @returns {{days:number, weekdays:number[], sessionMinutes:number, mode:'gym'|'activity'|'mixed', goalKey:string, goalLabel:string}}
 */
export function autoAvailability(profile, goal) {
    const goalKey = goal?.kindKey ?? 'unknown';
    const paths = pathIdsOf(profile);
    const activityPaths = paths.filter((x) => !isGymPath(x));
    const hasGym = paths.some(isGymPath);
    const hasActivity = activityPaths.length > 0;
    const mode = hasGym && hasActivity ? 'mixed' : hasGym ? 'gym' : 'activity';
    let days;
    let sessionMinutes;

    if (mode === 'mixed') {
        // 力量日与活动日交替。至少 5 天，保证健身房那半边至少能放下一套三天分化（推/拉/腿或全身 A/B）。
        // 活动途径选得多时，天数往上加，让每种都至少出现一次；封顶 6 天，留一天恢复。
        days = Math.min(6, Math.max(5, paths.length + activityPaths.length * 2));
        sessionMinutes = GYM_MINUTES[goalKey] ?? 60;
    }
    else if (mode === 'gym') {
        const method = profile?.method ? methodOf(profile.method) : null;
        if (method) {
            days = method.id === 'ppl' && HYPERTROPHY.has(goalKey) ? 6 : method.defaultDays;
        }
        else {
            // 新引导里选了健身房就必须选方式；这里只服务老档案 / 没走引导的默认值。
            days = goalKey === 'strength' || goalKey === 'rehab' ? 3 : 4;
        }
        sessionMinutes = GYM_MINUTES[goalKey] ?? 60;
    }
    else {
        days = ACTIVITY_DAYS[goalKey] ?? 4;
        // 同时选了多种活动途径时，每种至少分到两次，跟 buildActivityFramework 原来的分布口径一致。
        days = Math.min(6, Math.max(days, activityPaths.length * 2));
        sessionMinutes = ACTIVITY_MINUTES[goalKey] ?? 45;
    }

    days = Math.max(1, Math.min(7, Math.round(days)));
    return {
        days,
        weekdays: defaultWeekdaysFor(days),
        sessionMinutes,
        mode,
        goalKey,
        goalLabel: goalLabelOf(goal)
    };
}
