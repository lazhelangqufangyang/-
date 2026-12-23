import { byId, fitsEquipment } from './exercises.js';
import { isHomeMode } from './load.js';

/**
 * 训练方式（分化）的唯一口径。
 *
 * 网上比较火的几种练法，按「一周怎么分」来定义：
 * - 全身：每次蹲推拉都过一遍，2–3 天；
 * - 上下肢：上肢/下肢交替，4 天；
 * - 三分化：推/拉/腿，3 天（或 6 天重复一轮）；
 * - 四分化：胸+三头 / 背+二头 / 腿+臀 / 肩+手臂，4 天；
 * - 五分化：胸 / 背 / 腿 / 肩 / 手臂，5 天。
 *
 * 用户选好动作之后，这里只负责「把动作按动作模式分到每天」，
 * 伤病替换、器械过滤、分钟分配仍然交给 week.js 那一层，
 * 免得两套约束各说各话。
 */

const LOWER = new Set(['squat', 'hinge', 'hipThrust', 'lunge', 'legIso', 'calfRaise']);
const PUSH = new Set(['horizontalPush', 'chestIso', 'verticalPush', 'shoulderIso', 'triceps']);
const PULL = new Set(['verticalPull', 'horizontalPull', 'biceps']);

/**
 * 一个动作同时有「动作方向」和「身体部位」两类标签：
 * 三分化/上下肢按方向分，四/五分化按部位分，两边都能对上。
 */
export function tagsOf(ex) {
    if (!ex)
        return [];
    if (ex.pattern === 'cardio')
        return ['cardio'];
    if (ex.pattern === 'core')
        return ['core'];
    const prime = ex.muscles[0] ?? '';
    // 举重动作按「带不带接杠」分两类：高翻/高抓/抓举/挺举是下肢爆发，进腿日；
    // 高拉不接杠、主要练斜方和背，进拉日/背日。
    if (ex.pattern === 'powerClean') {
        return ['power', 'lower', /臀|后链/.test(prime) ? 'glute' : 'leg'];
    }
    if (ex.pattern === 'powerPull') {
        return ['power', 'pull', 'back'];
    }
    if (LOWER.has(ex.pattern)) {
        return ['lower', /臀|后链/.test(prime) ? 'glute' : 'leg'];
    }
    if (PUSH.has(ex.pattern)) {
        // 窄距卧推这种「动作方向是推、主动肌是三头」的，按部位归到三头
        if (/三头/.test(prime))
            return ['push', 'triceps'];
        if (/三角|肩|肩袖/.test(prime))
            return ['push', 'shoulder'];
        return ['push', 'chest'];
    }
    if (PULL.has(ex.pattern)) {
        if (/二头|肱桡/.test(prime))
            return ['pull', 'biceps'];
        return ['pull', 'back'];
    }
    return [];
}

const ROLE_SPECS = {
    // 全身：每次都要蹲、推、拉都过一遍
    fullA: { label: '全身 A', template: '全身 A', accepts: ['push', 'pull', 'lower'], priority: ['lower'] },
    fullB: { label: '全身 B', template: '全身 B', accepts: ['push', 'pull', 'lower'], priority: ['pull', 'lower'] },
    // 上下肢：两个上肢日一个推为主、一个拉为主
    upperA: { label: '上肢 A', template: '推', accepts: ['push', 'pull'], priority: ['push'] },
    upperB: { label: '上肢 B', template: '拉', accepts: ['push', 'pull'], priority: ['pull'] },
    lowerA: { label: '下肢 A', template: '腿', accepts: ['lower'], priority: ['squat'] },
    lowerB: { label: '下肢 B', template: '下肢与有氧', accepts: ['lower'], priority: ['hinge'] },
    // 三分化
    push: { label: '推', template: '推', accepts: ['push'], priority: [] },
    pull: { label: '拉', template: '拉', accepts: ['pull'], priority: [] },
    legs: { label: '腿', template: '腿', accepts: ['lower'], priority: [] },
    // 四/五分化
    chest: { label: '胸+三头', template: '胸+三头', accepts: ['chest', 'triceps'], priority: ['chest'] },
    back: { label: '背+二头', template: '背+二头', accepts: ['back', 'biceps'], priority: ['back'] },
    gluteLegs: { label: '腿+臀', template: '腿+臀', accepts: ['leg', 'glute'], priority: ['leg'] },
    shoulders: { label: '肩', template: '肩', accepts: ['shoulder'], priority: [] },
    arms: { label: '手臂', template: '手臂', accepts: ['biceps', 'triceps'], priority: [] },
    shoulderArms: { label: '肩+手臂', template: '肩+手臂', accepts: ['shoulder', 'biceps', 'triceps'], priority: ['shoulder'] }
};

const BASE = {
    full: ['fullA', 'fullB'],
    ul: ['upperA', 'lowerA', 'upperB', 'lowerB'],
    ppl: ['push', 'pull', 'legs'],
    four: ['chest', 'back', 'gluteLegs', 'shoulderArms'],
    five: ['chest', 'back', 'gluteLegs', 'shoulders', 'arms']
};

/**
 * 两个角色共用同一池时（上肢 A/B、全身 A/B），要把动作按「还剩几次同池的日子」平分，
 * 否则第一个上肢日会把所有上肢动作一次吃光，第二个上肢日只剩默认动作。
 */
const ROLE_FAMILY = {
    upperA: 'upper',
    upperB: 'upper',
    fullA: 'full',
    fullB: 'full'
};

export const METHOD_LIST = [
    {
        id: 'full',
        name: '全身分化',
        en: 'FULL BODY',
        intro: '每次把蹲、推、拉、髋铰链都过一遍，一周 2–3 天就能练全，动作模式一个不漏。',
        suitable: '一周只能练 2–3 次，或刚起步',
        defaultDays: 3,
        daysLabel: '一周 2–3 天'
    },
    {
        id: 'ul',
        name: '上下肢分化',
        en: 'UPPER / LOWER',
        intro: '上肢、下肢交替练，一周 4 天，每块肌群每周能轮到 2 次，力量和围度都能照顾。',
        suitable: '练过一阵，想每周每部位练两次',
        defaultDays: 4,
        daysLabel: '一周 4 天（可 2 天）'
    },
    {
        id: 'ppl',
        name: '三分化（推拉腿）',
        en: 'PUSH / PULL / LEGS',
        intro: '网上最火的分化：推日练胸肩三头，拉日练背二头，腿日练下肢，3 天一轮，也可以 6 天重复两轮。',
        suitable: '大多数想均衡增肌、力量的人',
        defaultDays: 3,
        daysLabel: '一周 3 天（或 6 天）'
    },
    {
        id: 'four',
        name: '四分化（胸背腿肩臂）',
        en: 'FOUR-WAY SPLIT',
        intro: '一天一个方向：胸+三头、背+二头、腿+臀、肩+手臂，四天一轮，单次练得更透。',
        suitable: '一周能练 4 天、想单块堆量',
        defaultDays: 4,
        daysLabel: '一周 4 天'
    },
    {
        id: 'five',
        name: '五分化（部位分化）',
        en: 'BRO SPLIT',
        intro: '一天只练一个部位：胸、背、腿、肩、手臂各一天，单部位练到彻底，是老派的健美练法。',
        suitable: '时间多、已有基础、想单部位堆量',
        defaultDays: 5,
        daysLabel: '一周 5 天'
    }
];

export const METHOD_IDS = METHOD_LIST.map((m) => m.id);

export function methodOf(id) {
    return METHOD_LIST.find((m) => m.id === id) ?? null;
}

/** 一周练哪几天：用户没选过训练日时，按方式的天数给一组「隔开休息日」的默认 */
export function defaultWeekdaysFor(count) {
    const n = Math.min(7, Math.max(1, Math.round(count) || 3));
    const map = {
        1: [3],
        2: [1, 4],
        3: [1, 3, 5],
        4: [1, 2, 4, 5],
        5: [1, 2, 3, 5, 6],
        6: [1, 2, 3, 4, 5, 6],
        7: [0, 1, 2, 3, 4, 5, 6]
    };
    return map[n];
}

/** 方式定了，一周几天就按几天展开：多出来的天数从第一天接着轮，天数不够就截断 */
export function sequenceFor(methodId, count) {
    const base = BASE[methodId] ?? BASE.ppl;
    const n = Math.min(7, Math.max(1, count));
    return Array.from({ length: n }, (_, i) => base[i % base.length]);
}

/** 每天排到几个动作：按你能练多久给一个常规动作数，用户点的动作不受这个限制 */
export function dayTargetFor(profile) {
    const m = profile?.sessionMinutes;
    if (m == null)
        return 4;
    if (m <= 35)
        return 3;
    if (m >= 60)
        return 5;
    return 4;
}

function rankOf(ex) {
    return ex.heavy ? 0 : ex.kind === 'compound' ? 1 : 2;
}

function priorityScore(spec, ex) {
    const tags = tagsOf(ex);
    let score = 0;
    for (const p of spec.priority ?? []) {
        if (tags.includes(p) || ex.pattern === p)
            score += 3;
    }
    return score;
}

function matches(spec, ex) {
    const tags = tagsOf(ex);
    return spec.accepts.some((a) => tags.includes(a));
}

function unplacedReason(p, ex) {
    if (ex.pattern === 'cardio')
        return '有氧动作按分钟数安排，没放进动作清单';
    if (!fitsEquipment(ex, isHomeMode(p)))
        return `需要${ex.equipment.join('/')}，你现在的器械条件做不了`;
    if ((p.avoidNames ?? []).some((k) => k.length > 1 && ex.name.includes(k)))
        return '在你说了不要的动作名单里';
    return '这个方式里没有对应的一天，或者当天已经排满 6 个动作';
}

function fillNames(ids) {
    return ids.map((id) => byId(id)?.name).filter(Boolean).join('、');
}

/**
 * 把「想练的动作」按方式摊到一周。
 * 返回的 exerciseIds 还没过伤病/器械，交给 week.js 的 placeExercise 再兜一次底。
 */
export function planModeWeek(p, methodId, weekdays, templates) {
    const seq = sequenceFor(methodId, weekdays.length);
    const picksRaw = [...new Set((p.methodPicks ?? []).filter((x) => typeof x === 'string'))];
    const picks = picksRaw.map(byId).filter(Boolean);
    const byDay = seq.map(() => []);
    const assigned = new Set();
    // 同池角色（上肢 A/B、全身 A/B）共用一个剩余次数，分摊才不会一边倒
    const left = {};
    for (const key of seq) {
        const fam = ROLE_FAMILY[key] ?? key;
        left[fam] = (left[fam] ?? 0) + 1;
    }

    const cap = 6;
    const target = dayTargetFor(p);

    // 第一轮：按每天的角色分。同一种角色出现两次时，按主项先分、其余留给下一轮，
    // 这样 6 天推拉腿不会把推的动作全堆在第一个推日。
    for (let i = 0; i < seq.length; i += 1) {
        const key = seq[i];
        const spec = ROLE_SPECS[key];
        if (!spec)
            continue;
        const fam = ROLE_FAMILY[key] ?? key;
        const cands = picks
            .filter((ex) => !assigned.has(ex.id) && matches(spec, ex))
            .sort((a, b) => priorityScore(spec, b) - priorityScore(spec, a) || rankOf(a) - rankOf(b));
        if (!cands.length) {
            left[fam] -= 1;
            continue;
        }
        const quota = Math.ceil(cands.length / Math.max(1, left[fam]));
        const room = Math.max(0, Math.min(cap - byDay[i].length, quota));
        for (const ex of cands.slice(0, room)) {
            byDay[i].push(ex.id);
            assigned.add(ex.id);
        }
        left[fam] -= 1;
    }

    // 核心动作没有专属的一天：放到动作最少的那天，收尾用
    for (const ex of picks.filter((x) => !assigned.has(x.id) && tagsOf(x).includes('core'))) {
        let idx = 0;
        for (let i = 1; i < byDay.length; i += 1) {
            if (byDay[i].length < byDay[idx].length)
                idx = i;
        }
        if (byDay[idx].length < cap) {
            byDay[idx].push(ex.id);
            assigned.add(ex.id);
        }
    }

    // 第二天起只补「你选的」不够的那几天：补到该方式的常规动作数，不把一天塞满。
    // 同一个方式里角色重复（全身 A/A、6 天推拉腿）时，同一天的模板动作会自然地再出现一次，
    // 这正是「同一套动作一周练两轮」的排法，所以补位不回避别的天已经用过的动作。
    const fillByDay = byDay.map((ids, i) => {
        const spec = ROLE_SPECS[seq[i]];
        const fill = [];
        if (!spec)
            return fill;
        const need = Math.max(0, target - ids.length);
        const pool = templates[spec.template]?.exerciseIds ?? [];
        for (const id of pool) {
            if (fill.length >= need)
                break;
            if (ids.includes(id) || fill.includes(id))
                continue;
            fill.push(id);
        }
        return fill;
    });

    const days = seq.map((key, i) => {
        const spec = ROLE_SPECS[key];
        const mine = byDay[i];
        const fill = fillByDay[i];
        const ids = [...mine, ...fill];
        const main = ids.map(byId).find((ex) => ex && (ex.heavy || ex.kind === 'compound')) ?? null;
        const selectNames = fillNames(fill);
        const headline = mine.length
            ? `你点的 ${mine.length} 个动作排在${spec.label}日${fill.length ? `；另外补了 ${selectNames}，把一天凑到 ${target} 个动作` : ''}`
            : `这一天你没点动作，按「${methodOf(methodId)?.name ?? ''}」的${spec.label}日默认安排补了 ${selectNames || '几个动作'}`;
        return {
            role: spec.label,
            focus: spec.label,
            headline,
            mainLiftId: main ? main.id : null,
            exerciseIds: ids,
            cardioMin: p.noCardio ? 0 : (templates[spec.template]?.cardioMin ?? 0),
            pickedIds: mine,
            filledIds: fill
        };
    });

    const used = new Set(days.flatMap((d) => d.exerciseIds));
    const unplaced = picks
        .filter((ex) => !used.has(ex.id))
        .map((ex) => ({ id: ex.id, name: ex.name, reason: unplacedReason(p, ex) }));

    return { days, unplaced };
}
