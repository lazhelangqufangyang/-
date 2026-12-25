import { AREA_CHOICES } from './engine/areas.js';
import { byId } from './engine/exercises.js';
import { repairLegacySkipped } from './engine/planEdits.js';
export const STORAGE_KEY = 'fitplan.v1';
/**
 * 本机工作区：游客/未登录用老键，登录后每个账号一套自己的存档。
 * 账号键由后端按 user id 生成，只是本机存键用的匿名标识，不是登录凭证。
 */
export const ACCOUNT_KEY = 'fitplan.account';
export function activeAccountKey() {
    try {
        return (localStorage.getItem(ACCOUNT_KEY) ?? '').trim();
    }
    catch {
        return '';
    }
}
export function setActiveAccountKey(value) {
    try {
        if (value)
            localStorage.setItem(ACCOUNT_KEY, String(value));
        else
            localStorage.removeItem(ACCOUNT_KEY);
    }
    catch {
        /* 存不了就按游客工作区走，不让登录本身失败 */
    }
}
/** 某个账号的存档键；不传账号就是游客那份老存档 */
export function workspaceStorageKey(account = activeAccountKey()) {
    return account ? `${STORAGE_KEY}@${account}` : STORAGE_KEY;
}
export function hasWorkspace(account) {
    try {
        return localStorage.getItem(workspaceStorageKey(account)) !== null;
    }
    catch {
        return false;
    }
}
export function clearGuestWorkspace() {
    try {
        localStorage.removeItem(STORAGE_KEY);
    }
    catch {
        /* 忽略 */
    }
}
/** 旧兜底键换到新账号键时把本机存档带过去；目标已经有存档就不动 */
export function copyWorkspace(from, to) {
    if (!from || !to || from === to)
        return false;
    try {
        const raw = localStorage.getItem(workspaceStorageKey(from));
        if (raw === null || localStorage.getItem(workspaceStorageKey(to)) !== null)
            return false;
        localStorage.setItem(workspaceStorageKey(to), raw);
        return true;
    }
    catch {
        return false;
    }
}
export function emptyProfile() {
    return {
        sex: null,
        age: null,
        heightCm: null,
        weightKg: null,
        bodyFatPct: null,
        experienceYears: null,
        lastSolidBlock: null,
        injuries: [],
        injuriesAnswered: false,
        commercialGym: null,
        extraEquipment: null,
        weekdays: null,
        sessionMinutes: null,
        goalWish: '',
        goal: null,
        // 训练方式（分化）：见 engine/splits.js 的 METHOD_LIST；null = 老用户，仍按天数套模板
        method: null,
        // 运动途径（可多选）：见 engine/paths.js 的 PATH_LIST；空数组 = 老用户，按健身房走
        paths: [],
        // 球类专项选的运动 id：见 engine/sports.js 的 SPORTS
        sport: null,
        // 目标（可多选）选中的 key 列表，第一个是主目标：见 engine/goals.js 的 GOAL_OPTIONS
        goalKeys: [],
        // 用户「调整 → 选动作」时点进周计划的动作
        methodPicks: [],
        sleepHours: null,
        dailySteps: null,
        dietRestrictions: null,
        noCardio: false,
        homeOnly: false,
        avoidNames: [],
        dayAreas: {},
        // 围度：不进引导，只在「我的 → 身体档案」里补，全部可空
        waistCm: null,
        hipCm: null,
        chestCm: null,
        armCm: null,
        shoulderCm: null,
        thighCm: null
    };
}
export function defaultSettings() {
    return {
        baseURL: 'https://api.deepseek.com/v1',
        apiKey: '',
        model: 'deepseek-chat',
        useAI: false
    };
}
export function initialState() {
    return {
        version: 1,
        profile: emptyProfile(),
        framework: null,
        weekPlan: null,
        sheets: [],
        setLogs: [],
        settings: defaultSettings(),
        onboardingDone: false,
        picked: [],
        pickedDate: '',
        favorites: [],
        activityLogs: [],
        mealLogs: [],
        measureLogs: [],
        /** 练的时候点过「刺痛」的记录：日历上留个点，下次练同一部位先提醒 */
        symptomLogs: [],
        /** 每天的恢复自评：睡眠 / 酸痛 / 疲劳 / 压力，补记录时不填就保持缺省 */
        readinessLogs: [],
        /** 一次力量训练的整次 RPE，按 sheetId 存在，供跨天恢复建议使用 */
        sessionLogs: []
    };
}
const ACTIVITY_KINDS = ['cardio', 'sport', 'lift', 'walk', 'other'];
const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
/** 老数据没有这些字段，导入和本机读取都要补成数组，不能让 UI 拿到 undefined */
function withLists(parsed) {
    return {
        picked: Array.isArray(parsed.picked) ? parsed.picked.filter((x) => typeof x === 'string') : [],
        pickedDate: typeof parsed.pickedDate === 'string' ? parsed.pickedDate : '',
        favorites: Array.isArray(parsed.favorites) ? parsed.favorites.filter((x) => typeof x === 'string') : [],
        activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs.filter(isActivityLog).map(cleanActivity) : [],
        mealLogs: Array.isArray(parsed.mealLogs) ? parsed.mealLogs.filter(isMealLog).map(cleanMeal) : [],
        measureLogs: Array.isArray(parsed.measureLogs) ? parsed.measureLogs.filter(isMeasureLog) : [],
        symptomLogs: Array.isArray(parsed.symptomLogs) ? parsed.symptomLogs.filter(isSymptomLog) : [],
        readinessLogs: Array.isArray(parsed.readinessLogs) ? parsed.readinessLogs.filter(isReadinessLog).map(cleanReadiness) : [],
        sessionLogs: Array.isArray(parsed.sessionLogs) ? parsed.sessionLogs.filter(isSessionLog) : []
    };
}
/** 刺痛记录：只留日期、部位和动作 id，够做日历标记和下次预警 */
function isSymptomLog(v) {
    return Boolean(v) && typeof v === 'object' && typeof v.date === 'string' && typeof v.part === 'string';
}
/** 恢复自评可以只填一部分，至少得有一个 1–3 的评分才留下 */
function isReadinessLog(v) {
    return Boolean(v) && typeof v === 'object' && typeof v.id === 'string' && typeof v.date === 'string'
        && ['sleep', 'soreness', 'fatigue', 'stress'].some((key) => {
            const n = Number(v[key]);
            return Number.isFinite(n) && n >= 1 && n <= 3;
        });
}
function cleanReadiness(v) {
    const out = { id: v.id, date: v.date };
    for (const key of ['sleep', 'soreness', 'fatigue', 'stress']) {
        const n = Number(v[key]);
        if (Number.isFinite(n) && n >= 1 && n <= 3)
            out[key] = n;
    }
    out.sorenessAreas = Array.isArray(v.sorenessAreas)
        ? [...new Set(v.sorenessAreas.filter((x) => AREA_CHOICES.includes(x)))]
        : [];
    if (typeof v.ts === 'string')
        out.ts = v.ts;
    return out;
}
function isSessionLog(v) {
    const s = v;
    return Boolean(s) && typeof s.id === 'string' && typeof s.date === 'string'
        && typeof s.sheetId === 'string' && Number.isFinite(Number(s.rpe))
        && Number(s.rpe) >= 1 && Number(s.rpe) <= 10;
}
/** 老数据没有 dayAreas，导入的 JSON 里它也可能被手改成别的东西：一律回落到空对象，UI 才敢直接取键 */
function cleanProfile(p) {
    const merged = { ...emptyProfile(), ...(p ?? {}) };
    const areas = merged.dayAreas;
    merged.dayAreas =
        areas && typeof areas === 'object' && !Array.isArray(areas)
            ? Object.fromEntries(Object.entries(areas).filter(([, v]) => typeof v === 'string'))
            : {};
    // 训练方式由 engine/splits.js 认；这里只保证「不是字符串就当没选过」，
    // 认不出来的 id 会在 buildFramework 里回落成原来的按天数排，不会把计划排崩。
    merged.method = typeof merged.method === 'string' && merged.method ? merged.method : null;
    const legacyPath = typeof merged.path === 'string' && merged.path ? merged.path : null;
    merged.paths = Array.isArray(merged.paths)
        ? [...new Set(merged.paths.filter((x) => typeof x === 'string'))]
        : [];
    if (!merged.paths.length && legacyPath)
        merged.paths = [legacyPath];
    merged.goalKeys = Array.isArray(merged.goalKeys)
        ? [...new Set(merged.goalKeys.filter((x) => typeof x === 'string'))]
        : [];
    merged.sport = typeof merged.sport === 'string' && merged.sport ? merged.sport : null;
    merged.methodPicks = Array.isArray(merged.methodPicks)
        ? [...new Set(merged.methodPicks.filter((x) => typeof x === 'string'))]
        : [];
    return merged;
}
export function loadState(account = activeAccountKey()) {
    try {
        const raw = localStorage.getItem(workspaceStorageKey(account));
        if (!raw)
            return initialState();
        const parsed = JSON.parse(raw);
        const framework = parsed.framework ?? null;
        return repairLegacySkipped(stripDemoRows({
            ...initialState(),
            onboardingDone: parsed.onboardingDone === true,
            framework,
            ...withLists(parsed),
            version: 1,
            profile: cleanProfile(parsed.profile),
            settings: { ...defaultSettings(), ...(parsed.settings ?? {}) },
            weekPlan: cleanWeekPlan(parsed.weekPlan),
            sheets: (parsed.sheets ?? []).map(cleanSheet),
            setLogs: parsed.setLogs ?? []
        }));
    }
    catch {
        return initialState();
    }
}
/**
 * 早期开发版用 ?__demo=1 往存档里灌过一批演示数据，id 全带 demo- 前缀。
 * 它跟账号无关，谁登上来都看得见同一批假记录，所以读存档时顺手清掉；
 * 真实记录的 id 是 uid() 生成的，不会撞上这个前缀。
 */
function stripDemoRows(state) {
    const keep = (list) => (Array.isArray(list) ? list.filter((x) => !String(x?.id ?? '').startsWith('demo-')) : list);
    return {
        ...state,
        sheets: keep(state.sheets),
        setLogs: keep(state.setLogs),
        activityLogs: keep(state.activityLogs),
        mealLogs: keep(state.mealLogs),
        measureLogs: keep(state.measureLogs)
    };
}
/** 只写当前版本认得的字段：删掉的页面（「问」的对话历史）不该一直挤在存档里 */
function slim(state) {
    return {
        version: state.version,
        profile: state.profile,
        framework: state.framework,
        weekPlan: state.weekPlan ?? null,
        sheets: state.sheets,
        setLogs: state.setLogs,
        settings: state.settings,
        onboardingDone: state.onboardingDone,
        picked: state.picked,
        pickedDate: state.pickedDate,
        favorites: state.favorites,
        activityLogs: state.activityLogs,
        mealLogs: state.mealLogs,
        measureLogs: state.measureLogs,
        symptomLogs: state.symptomLogs ?? [],
        readinessLogs: state.readinessLogs ?? [],
        sessionLogs: state.sessionLogs ?? []
    };
}
export function saveState(state, account = activeAccountKey()) {
    try {
        localStorage.setItem(workspaceStorageKey(account), JSON.stringify(slim(state)));
        return true;
    } catch {
        return false;
    }
}
export function exportJson(state) {
    const clean = slim(state);
    if (clean.settings && typeof clean.settings === 'object') {
        clean.settings = { ...clean.settings, apiKey: '' };
    }
    return JSON.stringify({ ...clean, exportedAt: new Date().toISOString() }, null, 2);
}
/** 导入时只接受已知字段，未知结构直接拒绝而不是塞进状态 */
export function parseImported(json) {
    const raw = JSON.parse(json);
    if (typeof raw !== 'object' || raw === null || !raw.profile) {
        throw new Error('文件里没有档案数据，可能不是本应用导出的 JSON');
    }
    const framework = raw.framework ?? null;
    const merged = {
        ...initialState(),
        onboardingDone: raw.onboardingDone === true,
        framework,
        ...withLists(raw),
        version: 1,
        profile: cleanProfile(raw.profile),
        settings: { ...defaultSettings(), ...(raw.settings ?? {}), apiKey: raw.settings?.apiKey ?? '' },
        weekPlan: cleanWeekPlan(raw.weekPlan),
        sheets: Array.isArray(raw.sheets) ? raw.sheets.map(cleanSheet) : [],
        setLogs: Array.isArray(raw.setLogs) ? raw.setLogs.filter(isSetLog).map(cleanSetLog) : []
    };
    return repairLegacySkipped(merged);
}
function isSetLog(v) {
    const s = v;
    return !!s && typeof s.slotId === 'string' && typeof s.exId === 'string' && typeof s.reps === 'number';
}
/** 递减组那一行的档位：手改的 JSON 里塞了不成形的档就整条丢掉这个字段 */
function cleanSetLog(l) {
    if (l.dropSteps === undefined)
        return l;
    const steps = Array.isArray(l.dropSteps)
        ? l.dropSteps
            .filter((s) => !!s && (s.weightKg === null || typeof s.weightKg === 'number') && typeof s.sets === 'number')
            .slice(0, 3)
        : [];
    return { ...l, dropSteps: steps.length ? steps : undefined };
}
/** 老存档没有周计划层；手改的 JSON 里日期键或动作列表不成形就整层丢掉，进页时会自动重排 */
function cleanWeekPlan(w) {
    if (!w || typeof w !== 'object' || typeof w.weekStart !== 'string' || !w.days || typeof w.days !== 'object' || Array.isArray(w.days))
        return null;
    const days = {};
    for (const [date, d] of Object.entries(w.days)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
            continue;
        days[date] = d && typeof d === 'object' && Array.isArray(d.exerciseIds)
            ? { ...d, exerciseIds: d.exerciseIds.filter((x) => typeof x === 'string') }
            : null;
    }
    return { weekStart: w.weekStart, key: typeof w.key === 'string' ? w.key : '', days };
}
/** 老存档的表没有 skipped 这个字段；里面的 id 不在表上了就当作没标 */
function cleanSheet(s) {
    const ids = new Set((s.slots ?? []).map((x) => x.id));
    return { ...s, skipped: Array.isArray(s.skipped) ? s.skipped.filter((id) => ids.has(id)) : [] };
}
/** 老记录没有 areas / exIds 这两个字段；手改的 JSON 里塞了词表以外的东西就丢掉 */
function cleanActivity(a) {
    return {
        ...a,
        areas: Array.isArray(a.areas) ? [...new Set(a.areas.filter((x) => AREA_CHOICES.includes(x)))] : [],
        exIds: Array.isArray(a.exIds) ? [...new Set(a.exIds.filter((x) => Boolean(byId(x))))] : []
    };
}
/** 导入的文件里混进奇怪结构的活动记录就丢掉这一条，不塞进状态 */
function isActivityLog(v) {
    const a = v;
    return (!!a &&
        typeof a.id === 'string' &&
        typeof a.date === 'string' &&
        typeof a.name === 'string' &&
        typeof a.minutes === 'number' &&
        a.minutes >= 0 &&
        typeof a.note === 'string' &&
        ACTIVITY_KINDS.includes(a.kind));
}
/** 热量允许空着（只记吃了什么）；填了就得是个非负数，0 在聚合里当作没估 */
function isMealLog(v) {
    const m = v;
    const num = (x) => x === null || x === undefined || (typeof x === 'number' && x >= 0);
    return (!!m &&
        typeof m.id === 'string' &&
        typeof m.date === 'string' &&
        typeof m.name === 'string' &&
        typeof m.note === 'string' &&
        MEAL_SLOTS.includes(m.slot) &&
        num(m.kcal) &&
        num(m.proteinG) &&
        num(m.carbsG) &&
        num(m.fatG) &&
        num(m.sugarG) &&
        num(m.sodiumMg) &&
        num(m.fiberG) &&
        num(m.calciumMg) &&
        num(m.ironMg) &&
        num(m.potassiumMg) &&
        num(m.vitaminDMcg) &&
        num(m.vitaminB12Mcg) &&
        num(m.magnesiumMg));
}
/** 老存档只到蛋白质为止，碳水/脂肪/糖/钠一律补成 null，UI 才敢直接读 */
function cleanMeal(m) {
    const num = (x) => (typeof x === 'number' && x >= 0 ? x : null);
    return {
        ...m,
        kcal: num(m.kcal),
        proteinG: num(m.proteinG),
        carbsG: num(m.carbsG),
        fatG: num(m.fatG),
        sugarG: num(m.sugarG),
        sodiumMg: num(m.sodiumMg),
        fiberG: num(m.fiberG),
        calciumMg: num(m.calciumMg),
        ironMg: num(m.ironMg),
        potassiumMg: num(m.potassiumMg),
        vitaminDMcg: num(m.vitaminDMcg),
        vitaminB12Mcg: num(m.vitaminB12Mcg),
        magnesiumMg: num(m.magnesiumMg)
    };
}
/** 体重和腰围都可以只填一边；两边都空的那种条目没意义，丢掉 */
function isMeasureLog(v) {
    const m = v;
    const num = (x) => x === null || x === undefined || (typeof x === 'number' && x > 0 && x < 500);
    return (!!m &&
        typeof m.id === 'string' &&
        typeof m.date === 'string' &&
        (m.note === undefined || typeof m.note === 'string') &&
        num(m.weightKg) &&
        num(m.waistCm) &&
        ((m.weightKg ?? null) !== null || (m.waistCm ?? null) !== null));
}
