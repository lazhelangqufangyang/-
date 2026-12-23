import { crossTrainFor, sportById } from './sports.js';
import { defaultWeekdaysFor } from './splits.js';
import { uid } from './time.js';
import { todayIso } from './time.js';
import { weekdayName } from './goals.js';

/**
 * 「途径」：你平时怎么动。健身房/居家走原来的「组 × 次数 × 重量」引擎，
 * 跑步、球类、游泳、太极、骑行走这里的「活动计划」（记时长 + 主观强度）。
 */
export const PATH_LIST = [
    { id: 'gym', name: '健身房', intro: '杠铃、哑铃、器械，按组 × 次数 × 重量练', suitable: '增肌、塑形、功能性力量' },
    { id: 'home', name: '居家自重', intro: '只有哑铃和自重，在家就能练', suitable: '没时间去健身房、想方便练' },
    { id: 'run', name: '跑步 / 快走', intro: '按时长和强度循序渐进，走跑结合起步', suitable: '减脂、心肺、耐力' },
    { id: 'sport', name: '球类专项', intro: '篮球、羽毛球等，配交叉训练补短板', suitable: '喜欢打球、想提升专项' },
    { id: 'swim', name: '游泳', intro: '低冲击全身运动，对关节友好', suitable: '关节养护、减脂、老人' },
    { id: 'taichi', name: '太极 / 散步', intro: '低强度，练平衡与柔韧，防跌倒', suitable: '老人、康复期、久坐族' },
    { id: 'cycle', name: '骑行 / 爬山', intro: '低冲击有氧', suitable: '减脂、关节养护' }
];

export const PATH_IDS = PATH_LIST.map((p) => p.id);

export function pathOf(id) {
    return PATH_LIST.find((p) => p.id === id) ?? null;
}

/** 非健身房途径：跑步/球类/游泳/太极/骑行 */
export function isActivityPath(path) {
    return Boolean(path) && path !== 'gym' && path !== 'home';
}

/** 每周动几天：康复最保守，健康体适能/减脂/运动表现多一两天 */
function freqFor(path, goal) {
    if (goal?.kindKey === 'rehab')
        return 3;
    if (goal?.kindKey === 'fitness')
        return path === 'taichi' ? 3 : 4;
    if (goal?.kindKey === 'lean' || goal?.kindKey === 'performance')
        return path === 'sport' ? 3 : 4;
    return 3;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** 一条活动会话：时长与强度按「途径 × 年龄 × 目标」给，不是拍脑袋 */
function sessionFor(path, p, goal) {
    const age = p.age;
    const elder = age != null && age >= 65;
    // 「康复」永远从低强度起步；健康体适能是年轻人时仍可慢跑，强度主要看年龄而非目标
    const gentle = goal?.kindKey === 'rehab';
    const baseMin = typeof p.sessionMinutes === 'number' ? p.sessionMinutes : 30;
    switch (path) {
        case 'run': {
            const walk = elder || gentle;
            return {
                type: 'run',
                name: walk ? '快走 / 散步' : '跑步 / 慢跑',
                minutes: walk ? clamp(baseMin, 15, 40) : clamp(baseMin, 20, 60),
                intensity: walk ? '中等偏低（走起来微喘但不累）' : '中等（能说话不能唱歌）'
            };
        }
        case 'swim':
            return {
                type: 'swim',
                name: '游泳',
                minutes: clamp(baseMin, 20, 45),
                intensity: elder || gentle ? '轻松（不追速度，量力游）' : '中等（游完能正常说话）'
            };
        case 'taichi':
            return {
                type: 'taichi',
                name: '太极 / 八段锦',
                minutes: clamp(baseMin, 15, 35),
                intensity: '低强度（看主观感觉，不追强度）'
            };
        case 'cycle':
            return {
                type: 'cycle',
                name: '骑行',
                minutes: clamp(baseMin, 20, 50),
                intensity: elder || gentle ? '轻松（平路为主）' : '中等（腿酸但能持续）'
            };
        case 'sport': {
            const sport = sportById(p.sport);
            return {
                type: 'sport',
                name: sport?.name ?? '篮球',
                minutes: clamp(baseMin, 30, 60),
                intensity: '按自己的节奏，整次 RPE 5–7'
            };
        }
        default:
            return { type: 'run', name: '快走 / 散步', minutes: 30, intensity: '中等偏低' };
    }
}

function activityWeeks(n) {
    const out = [];
    for (let i = 1; i <= n; i += 1) {
        out.push({
            index: i,
            theme: `第 ${i} 周 · ${i === 1 ? '先动起来' : '循序渐进'}`,
            intent: i === 1
                ? '这一周先建立节奏，不追求强度，把「每周动起来」这件事固定下来'
                : '在上周基础上每次加 2–5 分钟或一点点强度，以主观感觉为准',
            progression: '有氧时长每周增幅不超过 10%，痛则停',
            rpeBase: 6
        });
    }
    return out;
}

function activityRules(path, goal) {
    const rules = [
        `一周按 ${pathOf(path)?.name ?? ''} 的节奏动起来，重点是「每周动的天数」，而不是单次多猛`,
        '强度看主观感觉：练的时候能正常说话，就是合适的中等强度；老人和康复期不追力竭',
        '渐进：每周时长增幅不超过 10%，不连续两周同时加时长和强度'
    ];
    if (goal?.kindKey === 'rehab')
        rules.push('任何动作/运动出现刺痛就停，记下来「什么动作、什么角度疼」；持续疼痛先就医');
    if (goal?.kindKey === 'fitness')
        rules.push('四支柱都照顾到：有氧、力量（坐站起/靠墙静蹲）、平衡（单腿站）、柔韧');
    return rules;
}

/** 从 profile 里取活动途径（可多选），没有就给默认跑步 */
function normalizePaths(p) {
    const raw = Array.isArray(p.paths) && p.paths.length
        ? p.paths
        : (typeof p.path === 'string' && p.path ? [p.path] : ['run']);
    const acts = raw.filter(isActivityPath);
    return acts.length ? acts : ['run'];
}
/** 多个活动途径时每周天数要能摊开，保证每种至少出现两次 */
function freqForPaths(paths, goal) {
    const primary = paths[0] ?? 'run';
    return Math.min(6, Math.max(freqFor(primary, goal), paths.length * 2));
}

/** 非健身房途径：生成一周的活动计划，替代原来的「组 × 次数 × 重量」框架 */
export function buildActivityFramework(p, goal, keep) {
    const paths = normalizePaths(p);
    const given = p.weekdays;
    const weekdays = (Array.isArray(given) && given.length
        ? [...new Set(given.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
        : defaultWeekdaysFor(freqForPaths(paths, goal)));
    const names = paths.map((x) => pathOf(x)?.name ?? '').filter(Boolean).join('、');
    const assumed = [];
    if (!Array.isArray(given) || !given.length)
        assumed.push(`运动日没问过你，按「${names}」先排 ${weekdays.length} 天（${weekdays.map(weekdayName).join('、')}），在「运动」页可以改`);
    if (!p.goalWish.trim())
        assumed.push('你没写想练成什么样，这一轮按「先把每周动起来的天数固定住」排');

    const days = weekdays.map((weekday, i) => {
        const s = sessionFor(paths[i % paths.length], p, goal);
        return {
            weekday,
            role: s.name,
            focus: s.type,
            headline: `${s.name} ${s.minutes} 分钟 · ${s.intensity}`,
            mainLiftId: null,
            exerciseIds: [],
            activity: { type: s.type, name: s.name, minutes: s.minutes, intensity: s.intensity },
            substitutions: [],
            warmupMin: 0,
            mainMin: 0,
            cardioMin: 0,
            cooldownMin: 0
        };
    });

    // 球类专项：把「补什么短板」的交叉训练建议挂在框架上，界面当建议展示
    let crossTrain = null;
    if (paths.includes('sport')) {
        const sport = sportById(p.sport);
        crossTrain = sport ? { sport: sport.name, ...sport.crossTrain } : null;
    }

    return {
        id: keep?.id ?? uid('fw'),
        createdAt: new Date().toISOString(),
        startDate: keep?.startDate ?? todayIso(),
        weeksTotal: goal?.weeks ?? 8,
        days,
        weeks: activityWeeks(goal?.weeks ?? 8),
        rules: activityRules(paths[0], goal),
        goal,
        mode: null,
        paths,
        crossTrain,
        assumed
    };
}
