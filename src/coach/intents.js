import { AREA_OPTIONS } from '../engine/areas.js';
import { EXERCISES, byId } from '../engine/exercises.js';
import { addDaysIso, todayIso } from '../engine/time.js';
import { mondayOf } from '../engine/weekplan.js';
import {
    AREA_WORDS,
    GYM_OFF,
    GYM_ON,
    HURT,
    NEG,
    POS_CARDIO,
    RECOVER,
    avoidTokens,
    nameKeywords
} from '../engine/tweak.js';

/**
 * 本地命令层：把一句话翻成可执行的动作。
 * 这里只做“听懂”，不碰状态；预览、校验、落地都在 plan.js。
 * 听不出来就返回 question 或 clarify，不猜。
 */

const CN_WEEKDAY = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };
const EQUIP_PREFIX = /^(杠铃|哑铃|器械|固定器械|史密斯|绳索|龙门架|壶铃|弹力带|trx)/;

const QUESTION = /[?？]|多少|为什么|为啥|什么原因|怎么|怎样|如何|什么|哪|是不是|能不能|可不可以|要不要|该不该|合适|建议|推荐|正常|严重|多久|多长时间|哪个好|吗\s*$|呢\s*$/;
const WHY = /^(为什么|为啥|什么原因|怎么|怎样|如何|是不是|能不能|要不要|该不该|哪个)/;
const STRONG = /记录|记一下|记一笔|打卡|体重|腰围|称了|秤了|改成|换成|改练|调整成|不要|不想|别排|去掉|以后都|以后不|一直不|永久不/;
// 只收“完全明确、几乎没有歧义”的句式，命中才跳过模型；其余一律交给模型判断
const EXPLICIT = /^(以后(都)?(不要|不做)|这周(都)?(不要|不做)|本周(都)?(不要|不做)|周[一二三四五六日天](改成|换成|改练|休息)|记(一下|一笔)?(今天|昨天|刚才|早上|中午|晚上|早饭|午饭|晚饭|加餐)?(练了|做了|吃了|喝了)|(今天|昨天|刚才|早上|中午|晚上|早饭|午饭|晚饭|加餐)?(吃了|喝了)|(今天)?体重\s*\d|(今天)?腰围\s*\d)/;

/** 这句话是在问，还是在说一件已完成的事？模型不可用时本地也用它挡住“记一餐”式误判 */
export function looksLikeQuestion(text) {
    return QUESTION.test(String(text ?? '').trim());
}

const PAIN_AREA_WORD = /膝|腰|肩|踝|下背|脚踝|脚腕/;
const PAIN_WORD = /疼|痛|不舒服|不适|发炎|无力/;
/** 完全明确的命令才走本地快速路径；问句和模糊说法不在这里 */
export function isExplicitCommand(text) {
    const t = String(text ?? '').trim();
    // 「膝盖疼」「腰不舒服」这类也走本机：解析器能直接落成 injury 动作，不用花模型次数
    return !looksLikeQuestion(t) && (EXPLICIT.test(t) || (PAIN_AREA_WORD.test(t) && PAIN_WORD.test(t)));
}
const RECORD_WORD = /记录|记一下|记一笔|打卡|练了|做了/;
const CARDIO_WORD = /有氧|心肺|跑步机|椭圆机|动感单车|单车|划船机|跳绳|cardio/i;
// 「周三篮球」这类活动：不是部位，按有氧日落
const CARDIO_HINTS = /篮球|打球|足球|游泳|跑步|骑车|骑行|爬山|羽毛球|网球|跳绳/;

const SYN = {
    深蹲: ['back-squat', 'box-squat', 'goblet-squat', 'front-squat'],
    卧推: ['bench-press', 'db-bench-press', 'incline-db-press'],
    硬拉: ['conventional-deadlift', 'rdl'],
    推举: ['overhead-press', 'db-shoulder-press'],
    划船: ['bb-row', 'seated-cable-row', 'chest-supported-row'],
    下拉: ['lat-pulldown'],
    引体: ['pull-up', 'chin-up'],
    弯举: ['db-curl', 'hammer-curl'],
    侧平举: ['lateral-raise'],
    腿举: ['leg-press'],
    臀推: ['hip-thrust']
};

function uniq(list) {
    return [...new Set(list)];
}

/** 口语里的部位 → 记录页/周计划认的词。腹不是合法部位，必须落到核心。 */
export function bodyPartsOf(text) {
    const out = [];
    const add = (a) => {
        if (AREA_OPTIONS.includes(a) && !out.includes(a))
            out.push(a);
    };
    if (/胸/.test(text))
        add('胸');
    if (/背|背阔|斜方/.test(text))
        add('背');
    if (/肩|三角|后束/.test(text))
        add('肩');
    if (/手臂|胳膊|二头|三头|肱/.test(text))
        add('手臂');
    if (/腿|股四|腘绳|小腿/.test(text))
        add('腿');
    if (/臀|屁股/.test(text))
        add('臀');
    if (/腹|核心|肚子/.test(text))
        add('核心');
    return out;
}

/** 一句话里点到的动作；只认动作库真有的名字和常用叫法。 */
export function exercisesOf(text) {
    const out = [];
    for (const ex of EXERCISES) {
        if (text.includes(ex.name)) {
            out.push(ex.id);
            continue;
        }
        const stripped = ex.name.replace(EQUIP_PREFIX, '');
        if (stripped !== ex.name && stripped.length >= 2 && text.includes(stripped))
            out.push(ex.id);
    }
    for (const [word, ids] of Object.entries(SYN)) {
        if (!text.includes(word))
            continue;
        for (const id of ids) {
            if (byId(id))
                out.push(id);
        }
    }
    return uniq(out);
}

function weekdayFromText(text) {
    const m = /(?:周|星期)([一二三四五六日天])/.exec(text);
    return m ? CN_WEEKDAY[m[1]] : null;
}

/**
 * 说“周三”时，如果这周那个周三已经过去，默认指下一个周三；
 * 明确说“上周/上个星期”才往前找。预览里会写出具体日期。
 */
export function dateFromText(text, today = todayIso()) {
    if (/今天|今日/.test(text))
        return today;
    if (/昨天|昨日/.test(text))
        return addDaysIso(today, -1);
    if (/前天/.test(text))
        return addDaysIso(today, -2);
    if (/明天|明日/.test(text))
        return addDaysIso(today, 1);
    if (/后天/.test(text))
        return addDaysIso(today, 2);

    const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(text);
    if (iso)
        return iso[0];

    const md = /(\d{1,2})月(\d{1,2})[日号]?/.exec(text);
    if (md) {
        const month = Number(md[1]);
        const day = Number(md[2]);
        if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
            const year = today.slice(0, 4);
            const value = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            return value < today ? `${Number(year) + 1}-${value.slice(5)}` : value;
        }
    }

    const weekday = weekdayFromText(text);
    if (weekday === null)
        return today;
    const monday = mondayOf(today);
    let date = addDaysIso(monday, (weekday + 6) % 7);
    if (/上周|上个星期|上礼拜/.test(text))
        return addDaysIso(date, -7);
    if (/下周|下个星期|下礼拜/.test(text))
        return addDaysIso(date, 7);
    if (date < today)
        date = addDaysIso(date, 7);
    return date;
}

function cardioScope(text) {
    // 默认长期：只有明确说「这周 / 先 / 暂时」才缩到本周
    if (/这周以后|本周以后|从这周起|从今天起|以后|一直|永久|长期|再也|往后|每(?:周|次)/.test(text))
        return 'longterm';
    if (/这周|本周|这一周|这礼拜|这星期|今天|明天|后天|这次|先|暂时|只改/.test(text))
        return 'week';
    return 'longterm';
}

function dayScope(text) {
    // 默认长期：只有明确说「今天 / 这周 / 先」才只改本周
    if (/以后|每周|每次|一直|长期|永久|往后/.test(text))
        return 'longterm';
    if (/今天|明天|后天|这周|本周|这一周|这礼拜|这星期|这次|先|暂时|只改/.test(text))
        return 'week';
    return 'longterm';
}

function measureOf(text) {
    const weightM = /(?:体重|称了|秤了)[^\d]{0,6}(\d{2,3}(?:\.\d+)?)\s*(kg|公斤|斤)?/i.exec(text);
    const waistM = /腰围[^\d]{0,6}(\d{2,3}(?:\.\d+)?)\s*(cm|厘米)?/i.exec(text);
    if (!weightM && !waistM)
        return null;
    let weightKg = weightM ? Number(weightM[1]) : null;
    if (weightM && weightM[2] === '斤' && weightKg !== null)
        weightKg = Math.round((weightKg / 2) * 10) / 10;
    let waistCm = waistM ? Number(waistM[1]) : null;
    if (weightKg !== null && (!Number.isFinite(weightKg) || weightKg < 20 || weightKg > 300))
        weightKg = null;
    if (waistCm !== null && (!Number.isFinite(waistCm) || waistCm < 30 || waistCm > 200))
        waistCm = null;
    if (weightKg === null && waistCm === null)
        return null;
    return { weightKg, waistCm };
}

function minutesOf(text) {
    const m = /(\d{1,3})\s*(?:分钟|min)/i.exec(text);
    if (!m)
        return 0;
    const n = Number(m[1]);
    return Number.isFinite(n) && n >= 0 && n <= 300 ? n : 0;
}

function feelOf(text) {
    const m = /rpe\s*(\d{1,2}(?:\.\d)?)/i.exec(text);
    if (!m)
        return null;
    const n = Number(m[1]);
    return Number.isFinite(n) && n >= 1 && n <= 10 ? n : null;
}

function kindOf(exIds) {
    if (!exIds.length)
        return 'other';
    return exIds.some((id) => byId(id)?.pattern === 'cardio') ? 'cardio' : 'lift';
}

function areaFromWords(text) {
    // 「改成背和肩」「练背+肩」：一次点多个部位，按 + 拼给周计划
    const verb = /(?:改成|换成|改练|调整成|练|做)\s*([^，。；;、]{0,12})/.exec(text);
    if (verb) {
        const seg = verb[1];
        if (/全身/.test(seg))
            return '全身';
        const parts = bodyPartsOf(seg);
        if (parts.length)
            return [...new Set(parts)].join('+');
        if (CARDIO_HINTS.test(seg))
            return '有氧';
    }
    if (/改|换|调整/.test(text)) {
        const parts = bodyPartsOf(text);
        if (parts.length)
            return [...new Set(parts)].join('+');
        if (/有氧/.test(text))
            return '有氧';
    }
    return null;
}

/** 一句话里排了多天：按每个「周X」切段，各自成一条动作 */
function scheduleOf(text, now) {
    const hits = [];
    const re = /(?:周|星期)([一二三四五六日天])/g;
    let m;
    while ((m = re.exec(text)))
        hits.push({ weekday: CN_WEEKDAY[m[1]], start: m.index, end: re.lastIndex });
    if (hits.length < 2)
        return null;
    const scope = dayScope(text);
    const monday = mondayOf(now);
    const out = [];
    hits.forEach((h, i) => {
        const seg = text.slice(h.end, i + 1 < hits.length ? hits[i + 1].start : text.length);
        let date = addDaysIso(monday, (h.weekday + 6) % 7);
        // 只改这周时，已经过去的日子顺延到下周；长期规则只看周几，不用顺延
        if (scope !== 'longterm' && date < now)
            date = addDaysIso(date, 7);
        const parts = bodyPartsOf(seg);
        if (parts.length)
            out.push({ kind: 'dayArea', date, area: [...new Set(parts)].join('+'), scope });
        else if (CARDIO_HINTS.test(seg))
            out.push({ kind: 'dayArea', date, area: '有氧', scope });
        else if (/休息|不练|不排|歇|空/.test(seg))
            out.push({ kind: 'restDay', date, scope });
    });
    return out.length >= 2 ? out : null;
}

/**
 * @returns {{ok:boolean, question?:boolean, actions?:Array, clarify?:string, reason?:string}}
 */
export function parseCommand(input, state = null, now = todayIso()) {
    const text = String(input ?? '').trim();
    if (!text)
        return { ok: false, reason: '先说一句要改什么' };

    // 「为什么/怎么/是不是」开头是问句，就算里面有「改成」也不能当命令执行；
    // 「周三改成背可以吗」是请求，末尾的「吗」不挡住执行。
    if (WHY.test(text) || (QUESTION.test(text) && !STRONG.test(text)))
        return { ok: false, question: true };

    const actions = [];
    const parts = bodyPartsOf(text);
    const exIds = exercisesOf(text);
    const date = dateFromText(text, now);
    const weekStart = mondayOf(now);
    const weekEnd = addDaysIso(weekStart, 6);
    const outsideWeek = date < weekStart || date > weekEnd;

    // 1. 体重 / 腰围
    const measure = measureOf(text);
    if (measure) {
        actions.push({ kind: 'measure', date, ...measure });
        return { ok: true, actions };
    }
    if (/体重|腰围/.test(text) && !/\d/.test(text))
        return { ok: true, actions: [], clarify: '体重或腰围是多少？比如「今天体重 72.3」。' };

    // 2. 记一次训练
    if (RECORD_WORD.test(text) && (parts.length || exIds.length)) {
        const names = exIds.map((id) => byId(id)?.name).filter(Boolean);
        actions.push({
            kind: 'activity',
            date,
            areas: parts,
            exIds,
            minutes: minutesOf(text),
            feel: feelOf(text),
            name: names.length ? names.join('、') : parts.join('、'),
            activityKind: kindOf(exIds)
        });
        return { ok: true, actions };
    }
    if (RECORD_WORD.test(text) && !parts.length && !exIds.length)
        return { ok: true, actions: [], clarify: '记哪天的什么？比如「记今天练了肩和腹」。' };

    // 3. 一次说好几天（「周一休息，周二背和肩，周三篮球…」）
    const schedule = scheduleOf(text, now);
    if (schedule) {
        // 默认按周几长期排；明确说「这周」才只改本周，排到下周的日期会让预览对不上这周的表
        if (schedule.some((a) => a.scope !== 'longterm' && (a.date < weekStart || a.date > weekEnd)))
            return { ok: true, actions: [], clarify: '这周剩下的日子对不上你说的周几。要长期排就别说「这周」，比如「周一休息、周二练背和肩」。' };
        return { ok: true, actions: schedule };
    }

    // 3. 周计划某一天
    const weekday = weekdayFromText(text);
    const dayWord = weekday !== null || /今天|明天|后天/.test(text);
    const area = areaFromWords(text);
    const rest = /休息|不练|不排|歇|空出来/.test(text);
    if (dayWord && (area || rest) && outsideWeek && dayScope(text) !== 'longterm') {
        return {
            ok: true,
            actions: [],
            clarify: `你点的这天（${date}）不在本周（${weekStart} 到 ${weekEnd}）。只改本周的话选本周内的日子；要长期改，说「以后每周都这样」。`
        };
    }
    if (dayWord && area && !/不练|不想练/.test(text) && (weekday !== null || /改成|换成|改练|调整成/.test(text))) {
        actions.push({ kind: 'dayArea', date, area, scope: dayScope(text) });
    }
    else if (weekday !== null && rest && !area) {
        actions.push({ kind: 'restDay', date, scope: dayScope(text) });
    }
    else if (weekday !== null && /不练|不想练/.test(text) && parts.length) {
        return {
            ok: true,
            actions: [],
            clarify: `${parts.join('、')}不想练的话，是想换成别的部位，还是这天直接休息？`
        };
    }

    // 4. 有氧
    const cardioWord = CARDIO_WORD.test(text);
    if (cardioWord && NEG.test(text))
        actions.push({ kind: 'cardio', value: 'off', scope: cardioScope(text) });
    else if (cardioWord && POS_CARDIO.test(text))
        actions.push({ kind: 'cardio', value: 'on', scope: cardioScope(text) });

    // 5. 器械条件
    if (GYM_OFF.test(text))
        actions.push({ kind: 'gym', value: 'home' });
    if (GYM_ON.test(text))
        actions.push({ kind: 'gym', value: 'full' });

    // 6. 伤 / 恢复
    const hurtAreas = Object.keys(AREA_WORDS).filter((a) => AREA_WORDS[a].test(text));
    if (hurtAreas.length) {
        for (const areaKey of hurtAreas) {
            if (RECOVER.test(text))
                actions.push({ kind: 'heal', area: areaKey });
            else if (HURT.test(text))
                actions.push({ kind: 'injury', area: areaKey, triggers: text.slice(0, 120) });
        }
    }

    // 7. 点名不要的动作
    if (NEG.test(text)) {
        const names = avoidTokens(text, nameKeywords());
        if (names.length)
            actions.push({ kind: 'avoid', names });
    }

    if (actions.length)
        return { ok: true, actions };

    if (/改计划|调整计划|换个计划/.test(text))
        return { ok: true, actions: [], clarify: '想改哪一天、改成什么？比如「周三改成背」或「以后不要有氧」。' };

    return { ok: false, reason: '没听出要改什么', question: QUESTION.test(text) };
}

/** 给界面用的能力清单，和详情页共用一份，避免文案两处维护 */
export const COACH_EXAMPLES = [
    { text: '以后不要有氧', hint: '整份计划去掉有氧，力量动作不动' },
    { text: '周三改成背', hint: '默认以后每周三都练背；说「这周三」才只改本周' },
    { text: '记今天练了肩和腹', hint: '记一条手动训练，不编动作和组数' },
    { text: '今天体重 72.3', hint: '记体重，同一天再记会覆盖' },
    { text: '为什么深蹲膝盖疼', hint: '列可能因素、红旗和替代动作，不诊断' }
];

/** 「部位疼痛」快捷入口的选项：每一句都能被本机解析成一条 injury 动作 */
export const PAIN_AREAS = [
    { key: 'knee', label: '膝盖', text: '膝盖疼' },
    { key: 'lowBack', label: '腰', text: '腰疼' },
    { key: 'shoulder', label: '肩膀', text: '肩膀疼' },
    { key: 'ankle', label: '脚踝', text: '脚踝疼' }
];
