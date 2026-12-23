/**
 * 饮食记录的本地解析：把「今天吃了两碗米饭和一份土豆丝」拆成能落地的条目。
 *
 * 只做确定性的事：拆句、认量词、查食物表。热量取表里的区间中点，不认识的菜
 * 一律不给数（kcal = null），界面写「未计」——宁可少一个数，也不编一个数。
 * 认不出来就返回 null，交给模型回答，不再用一句模板把用户挡住。
 */
import { estimateMeal } from '../engine/foodHints.js';

const NUM = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 半: 0.5 };
const UNIT = '碗|份|个|杯|片|根|块|勺|把|盒|袋|串|只|条|张|克|g|毫升|ml';

export const SLOT_LABELS = {
    breakfast: '早餐',
    lunch: '午餐',
    dinner: '晚餐',
    snack: '加餐'
};

/** 一餐的时间：早 10 点前、15 点前算午饭、21 点前算晚饭，其余算加餐 */
export function slotOfNow(date = new Date()) {
    const h = date.getHours();
    if (h < 10)
        return 'breakfast';
    if (h < 15)
        return 'lunch';
    if (h < 21)
        return 'dinner';
    return 'snack';
}

function slotFromText(text) {
    if (/早饭|早餐|早上吃/.test(text))
        return 'breakfast';
    if (/午饭|午餐|中午吃/.test(text))
        return 'lunch';
    if (/晚饭|晚餐|晚上吃/.test(text))
        return 'dinner';
    if (/加餐|夜宵|零食|宵夜/.test(text))
        return 'snack';
    return null;
}

function toNumber(raw) {
    if (!raw)
        return 1;
    if (/^[0-9.]+$/.test(raw))
        return Number(raw);
    return NUM[raw] ?? 1;
}

/** 只认「数量 + 量词」开头的写法；没写数量按 1 份算 */
function pickQty(part) {
    const m = new RegExp(`^([0-9]+(?:\\.[0-9]+)?|[零一二两三四五六七八九十半]+)?\\s*(${UNIT})?\\s*(.+)$`).exec(part.trim());
    if (!m)
        return null;
    const qty = m[1] ? toNumber(m[1]) : 1;
    const unit = m[2] ?? null;
    const name = (m[3] ?? '').trim();
    if (!name)
        return null;
    return { qty: qty > 0 ? qty : 1, unit, name };
}

function nutrientMid(item, key) {
    const meta = item.nutrients.find((n) => n.key === key);
    if (!meta)
        return null;
    return Math.round(((meta.low + meta.high) / 2) * 10) / 10;
}

/** 口语里只有一个字的说法，先补成全名再查表 */
const ALIAS = {
    饭: '米饭',
    白饭: '米饭',
    米: '米饭',
    面: '面条',
    面条儿: '面条',
    粥: '白粥',
    蛋: '鸡蛋',
    奶: '纯牛奶',
    牛奶: '纯牛奶',
    肉: '瘦肉'
};

/** 一条 item → 一条 mealLog 需要的字段；查不到就只保留名字 */
function entryOf(parsed, qty) {
    const own = parsed.name;
    const found = estimateMeal(ALIAS[own] ?? own);
    if (!found)
        return unmatched(own);
    const label = found.items.map((i) => i.label).join(' + ');
    // 「牛肉面」里只认出了「牛肉」：剩下的是主食（面/饭/粉…），热量就不是这一碗的数，
    // 宁可标「未计」也不拿牛肉的数冒充一碗面。反过来「饭」被识别成「米饭」是缩写，照收。
    const rest = own.includes(label)
        ? own.replace(new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '').replace(/[+\s]/g, '')
        : '';
    if (rest && /[面饭粉粥饼包饺]/.test(rest))
        return unmatched(own);
    const kcal = Math.round(((found.low + found.high) / 2) * qty);
    return {
        name: own,
        kcal,
        proteinG: mul(nutrientMid(found, 'protein'), qty),
        carbsG: mul(nutrientMid(found, 'carbs'), qty),
        fatG: mul(nutrientMid(found, 'fat'), qty),
        sugarG: mul(nutrientMid(found, 'sugar'), qty),
        sodiumMg: mul(nutrientMid(found, 'salt'), qty),
        matched: true
    };
}

function unmatched(name) {
    return { name, kcal: null, proteinG: null, carbsG: null, fatG: null, sugarG: null, sodiumMg: null, matched: false };
}

function mul(value, qty) {
    if (value === null || value === undefined)
        return null;
    return Math.round(value * qty * 10) / 10;
}

const EAT_VERB = /(吃了|喝过|喝了|吃的是|来了一份|干了两|点了一份|干了|造了|整了|来了)/;
const TRAILING = /[，,。.\s]*(记录|记一下|记一笔|打卡|帮我记|记上|存一下).*$/;
const FOODY = /吃|喝|餐|饭|夜宵|零食|早餐|午餐|晚餐|加餐|早饭|午饭|晚饭/;
const ANY_QTY = new RegExp(`[0-9]+(?:\\.[0-9]+)?|[零一二两三四五六七八九十半]\\s*(${UNIT})`);

/**
 * 解析一句「吃了什么」。
 * 返回 { ok, actions, clarify } 与本地命令同一套形状；认不出就返回 null。
 */
export function parseMeal(text, opts = {}) {
    const raw = String(text ?? '').trim();
    if (!raw)
        return null;
    // 「每天要喝多少蛋白粉合适」是咨询，不是一餐；问句不在这里落记录。
    // 模型仍然可以把它判成 answer，本地解析器只负责执行模型判定的“记录”。
    if (/多少|怎么|怎样|如何|为什么|建议|推荐|合适|该不该|吗\s*$|呢\s*$/.test(raw))
        return null;
    if (!FOODY.test(raw) && !ANY_QTY.test(raw))
        return null;

    let body = raw;
    // 「记录一下：早餐两个包子」这种把动词写在前面的，先把动作词剥掉
    body = body.replace(/^(帮我|请)?\s*(记录一下|记一下|记一笔|记上|打卡|存一下)[：:，,\s]*/, '');
    const verb = EAT_VERB.exec(body);
    if (verb)
        body = body.slice(verb.index + verb[0].length);
    body = body.replace(TRAILING, '');

    // 没有「和 / 、」分隔时，按「数量 + 量词」再切一刀：两个包子一杯豆浆
    const chunked = body.replace(/([0-9]+(?:\.[0-9]+)?|[零一二两三四五六七八九十半]+)\s*(碗|份|个|杯|片|根|块|勺|把|盒|袋|串|只|条|张)/g, '｜$1$2');
    const parts = chunked
        .split(/[｜和、，,＋+；;]|还有|以及|外加/)
        .map((s) => s.trim())
        .filter(Boolean)
        .filter((s) => !/^(今天|昨天|刚才|早上|中午|晚上|午饭|晚饭|早餐|午餐|晚餐|加餐|夜宵|吃|喝了|吃了|干了|造了|整了|来了|点了一份|来了一份)$/.test(s));

    if (!parts.length)
        return null;

    const items = [];
    for (const part of parts) {
        const parsed = pickQty(part);
        if (!parsed)
            continue;
        // 「一份」这种只有量词没有菜的，跳过
        if (!parsed.name || /^的$/.test(parsed.name))
            continue;
        items.push({ ...entryOf(parsed, parsed.qty), explicit: Boolean(parsed.unit) });
    }
    if (!items.length)
        return null;

    // 一条都对不上食物表、也没有写份量的，交给模型判断；写了「一碗/两份」的照记，热量标未计
    if (!items.some((i) => i.matched || i.explicit))
        return null;

    const slot = slotFromText(raw) ?? slotOfNow(opts.now ? new Date(opts.now) : new Date());
    return {
        ok: true,
        actions: [{
            kind: 'meal',
            date: opts.date ?? todayOf(),
            slot,
            items: items.map(({ explicit, ...rest }) => rest)
        }],
        clarify: null
    };
}

function todayOf() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
