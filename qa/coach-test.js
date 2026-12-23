import { emptyProfile } from '../src/store.js';
import { weekdayName, wishToGoal } from '../src/engine/goals.js';
import { buildFramework } from '../src/engine/week.js';
import { buildWeekPlan, fwForWeek, mondayOf } from '../src/engine/weekplan.js';
import { buildSheet } from '../src/engine/day.js';
import { addDaysIso, todayIso, weekdayOf } from '../src/engine/time.js';
import { byId } from '../src/engine/exercises.js';
import { isExplicitCommand, looksLikeQuestion, parseCommand } from '../src/coach/intents.js';
import { parseMeal } from '../src/coach/meal.js';
import { applyCoachActions, previewCoachActions } from '../src/coach/plan.js';

let pass = 0;
let fail = 0;
function ok(cond, label, extra = '') {
    if (cond) {
        pass += 1;
        console.log(`  ✓ ${label}`);
    }
    else {
        fail += 1;
        console.error(`  ✗ ${label}${extra ? `  ${extra}` : ''}`);
    }
}
function head(s) {
    console.log(`\n══ ${s}`);
}

const today = todayIso();
const profile = {
    ...emptyProfile(),
    sex: 'male',
    age: 28,
    heightCm: 178,
    weightKg: 78,
    experienceYears: 2,
    lastSolidBlock: '2025-06',
    injuries: [],
    injuriesAnswered: true,
    commercialGym: true,
    extraEquipment: '',
    weekdays: [1, 2, 3, 4, 5, 6, 0],
    sessionMinutes: 60,
    goalWish: '减脂，肚子小一点',
    sleepHours: 7,
    dailySteps: 8000,
    dietRestrictions: '无'
};
profile.goal = wishToGoal(profile);
const fw = buildFramework(profile, profile.goal);
const weekPlan = buildWeekPlan(fw, mondayOf(today));
const sheet = buildSheet(profile, fwForWeek(fw, weekPlan), { totalMinutes: null, wantArea: null, wantAreas: [] }, [], today, {
    picked: [],
    acts: [],
    skipped: []
});
const state = {
    version: 1,
    profile,
    framework: fw,
    weekPlan,
    sheets: [sheet],
    setLogs: [],
    settings: {},
    onboardingDone: true,
    picked: [],
    pickedDate: '',
    favorites: [],
    activityLogs: [],
    mealLogs: [],
    measureLogs: []
};
const cardioSlotsBefore = sheet.slots.filter((s) => s.kind === 'cardio').length;
const strengthNamesBefore = Object.fromEntries(Object.entries(weekPlan.days).map(([date, day]) => [date, (day?.exerciseIds ?? []).map((id) => byId(id)?.name).filter(Boolean)]));

head('A 以后不要有氧');
const a1 = parseCommand('以后不要有氧', state);
ok(a1.ok && a1.actions?.[0]?.kind === 'cardio' && a1.actions[0].value === 'off' && a1.actions[0].scope === 'longterm', '解析为长期去有氧');
const a1Preview = previewCoachActions(state, a1.actions);
ok(a1Preview.changed && a1Preview.lines.some((l) => l.includes('有氧')), '预览里有有氧改动');
const a1Next = applyCoachActions(state, a1.actions);
ok(a1Next.profile.noCardio === true, '档案 noCardio=true');
ok(a1Next.framework.id === fw.id && a1Next.framework.startDate === fw.startDate, '框架 id / 开始日不变');
ok(a1Next.framework.days.every((d) => d.cardioMin === 0), '框架所有训练日有氧归零');
ok(a1Next.framework.days.every((d) => d.exerciseIds.every((id) => byId(id)?.pattern !== 'cardio')), '框架里不再有有氧动作');
ok(a1Next.weekPlan && Object.values(a1Next.weekPlan.days).every((d) => !d || d.cardioMin === 0), '本周日历代有氧归零');
ok(a1Next.sheets[0].slots.filter((s) => s.kind === 'cardio').length === 0, '今天表上没有有氧行');
ok(state.profile.noCardio === false && state.sheets[0].slots.length === sheet.slots.length, '纯函数：原 state 没被改');

head('B 这周不要有氧');
const b1 = parseCommand('这周不要有氧', state);
ok(b1.ok && b1.actions[0].scope === 'week', '解析为只改本周');
const b1Next = applyCoachActions(state, b1.actions, { scope: 'week' });
ok(b1Next.profile.noCardio === false, '档案不动');
ok(b1Next.framework === fw, '框架不动');
ok(Object.values(b1Next.weekPlan.days).every((d) => !d || d.cardioMin === 0), '本周有氧归零');
ok(b1Next.sheets[0].slots.filter((s) => s.kind === 'cardio').length === 0, '今天表上有氧行去掉');
const strengthAfter = Object.fromEntries(Object.entries(b1Next.weekPlan.days).map(([date, day]) => [date, (day?.exerciseIds ?? []).map((id) => byId(id)?.name).filter(Boolean)]));
ok(Object.keys(strengthNamesBefore).every((date) => {
    const before = strengthNamesBefore[date].filter((n) => !/跑步|划船机|单车|椭圆|跳绳/.test(n));
    const after = strengthAfter[date].filter((n) => !/跑步|划船机|单车|椭圆|跳绳/.test(n));
    return before.join('|') === after.join('|');
}), '力量动作没被减掉');

head('C 记一次训练：肩 + 腹');
const c1 = parseCommand('记今天练了肩和腹', state);
ok(c1.ok && c1.actions?.[0]?.kind === 'activity', '解析为记录动作');
ok(c1.actions[0].areas.includes('肩') && c1.actions[0].areas.includes('核心'), '腹映射成核心');
const c1Next = applyCoachActions(state, c1.actions);
const act = c1Next.activityLogs[0];
ok(c1Next.activityLogs.length === 1 && act.date === today && act.kind === 'other', '写进 activityLogs，日期今天，手动');
ok(act.name.includes('肩') && act.name.includes('核心') && act.minutes === 0, '名字和时长正确，不编组数');
const c1Preview = previewCoachActions(state, c1.actions);
ok(c1Preview.lines.some((l) => l.includes('肩')), '预览里能看到记录内容');

head('D 记体重');
const d1 = parseCommand('今天体重 72.3', state);
ok(d1.ok && d1.actions?.[0]?.kind === 'measure' && d1.actions[0].weightKg === 72.3, '解析出体重 72.3');
const d1Next = applyCoachActions(state, d1.actions);
ok(d1Next.measureLogs.at(-1).weightKg === 72.3 && d1Next.measureLogs.at(-1).date === today, '写进 measureLogs');
const d2 = applyCoachActions(d1Next, parseCommand('今天体重 72.1', state).actions);
ok(d2.measureLogs.length === 1 && d2.measureLogs[0].weightKg === 72.1, '同一天再记只保留一条');
const dWarning = previewCoachActions(d1Next, parseCommand('今天体重 72.1', state).actions).warnings.join('|');
ok(dWarning.includes('覆盖'), '覆盖前有提示');

head('E 改某一天（本周内）');
const todayName = weekdayName(weekdayOf(today));
const e1 = parseCommand(`${todayName}改成背`, state);
ok(e1.ok && e1.actions?.[0]?.kind === 'dayArea' && e1.actions[0].area === '背', '解析为改今天部位');
const eDate = e1.actions[0].date;
const e1Next = applyCoachActions(state, e1.actions, { scope: 'week' });
ok(e1Next.weekPlan.days[eDate]?.focus.includes('背'), '今天变成背');
ok(e1Next.framework === fw, '只改本周，框架不动');
const ePreview = previewCoachActions(state, e1.actions);
ok(ePreview.lines.some((l) => l.includes(todayName)), '预览里写出这天');

head('E2 下周的周三：用 future state 验证通用星期');
const nextMonday = addDaysIso(mondayOf(today), 7);
const futureState = {
    ...state,
    weekPlan: buildWeekPlan(fw, nextMonday),
    sheets: []
};
const nextWed = addDaysIso(nextMonday, 2);
const e2 = parseCommand('周三改成背', futureState, nextMonday);
ok(e2.ok && e2.actions?.[0]?.kind === 'dayArea' && e2.actions[0].date === nextWed, '下周三解析到正确日期');
const e2Next = applyCoachActions(futureState, e2.actions, { scope: 'week' });
ok(e2Next.weekPlan.days[nextWed]?.focus.includes('背'), '下周三变成背');

head('F 某天休息');
const f1 = parseCommand(`${todayName}休息`, state);
ok(f1.ok && f1.actions?.[0]?.kind === 'restDay', '解析为休息日');
const f1Next = applyCoachActions(state, f1.actions);
ok(f1Next.weekPlan.days[f1.actions[0].date] === null, '今天变成 null（休息）');

head('G 别排卧推');
const g1 = parseCommand('别排卧推', state);
ok(g1.ok && g1.actions?.[0]?.kind === 'avoid' && g1.actions[0].names.some((n) => n.includes('卧推')), '解析出避让卧推');
const g1Next = applyCoachActions(state, g1.actions);
ok(g1Next.profile.avoidNames.some((n) => n.includes('卧推')), '档案记下卧推');
ok(g1Next.framework.days.every((d) => d.exerciseIds.every((id) => !(byId(id)?.name ?? '').includes('卧推'))), '框架里没有卧推');

head('H 膝盖不舒服');
const h1 = parseCommand('我膝盖不舒服', state);
ok(h1.ok && h1.actions?.[0]?.kind === 'injury' && h1.actions[0].area === 'knee', '解析为膝不适');
const h1Next = applyCoachActions(state, h1.actions);
ok(h1Next.profile.injuries.some((i) => i.area === 'knee'), '档案记下膝');
ok(previewCoachActions(state, h1.actions).warnings.some((w) => w.includes('不是诊断')), '有不是诊断的提示');

head('I 已记过组：今天不重建、记录不丢');
const cardioSlot = sheet.slots.find((s) => s.kind === 'cardio') ?? {
    id: 'cardio-test',
    kind: 'cardio',
    exId: null,
    name: '有氧：测试 10 分钟',
    muscles: [],
    equipment: '',
    startSec: 0,
    durationSec: 600,
    sets: 0,
    restSec: 0,
    setPlan: [],
    prIntent: false,
    note: '',
    cautionNote: '',
    unit: '无'
};
const sheetForLog = sheet.slots.includes(cardioSlot) ? sheet : { ...sheet, slots: [...sheet.slots, cardioSlot] };
const loggedState = {
    ...state,
    sheets: [sheetForLog],
    setLogs: [{
        slotId: cardioSlot.id,
        sheetId: sheetForLog.id,
        exId: cardioSlot.exId ?? cardioSlot.name,
        date: today,
        setIdx: 0,
        weightKg: 0,
        reps: 1,
        targetReps: 1,
        rpe: null,
        ts: new Date().toISOString()
    }]
};
const i1Next = applyCoachActions(loggedState, parseCommand('以后不要有氧', loggedState).actions);
ok(i1Next.setLogs.length === 1, '已记的组没丢');
ok(i1Next.sheets[0].slots.some((s) => s.id === cardioSlot.id), '已记的有氧行保留');
ok(i1Next.sheets[0].slots.filter((s) => s.kind === 'cardio').length === 1, '今天不重建整张表');
ok(previewCoachActions(loggedState, parseCommand('以后不要有氧', loggedState).actions).warnings.some((w) => w.includes('有氧')), '提示记录保留');

head('J 问题不当作命令');
const j1 = parseCommand('为什么深蹲膝盖疼', state);
ok(!j1.ok && j1.question === true, '问句交给模型');
const j2 = parseCommand('我今天心情不错', state);
ok(!j2.ok && !j2.question, '没听出动作');
const j3 = parseCommand('为什么周三改成背', state);
ok(!j3.ok && j3.question === true, '「为什么」开头不会被当成改计划');

head('L 意图判断：咨询 vs 记录');
ok(looksLikeQuestion('我186cm80kg，每天要喝多少蛋白粉合适'), '蛋白粉问题识别为咨询');
ok(!looksLikeQuestion('中午吃了两个包子'), '吃饭陈述不是问句');
ok(isExplicitCommand('以后不要有氧') && isExplicitCommand('今天体重 72.3') && isExplicitCommand('记今天练了肩和腹'), '完全明确的命令走本地快速路径');
ok(!isExplicitCommand('我吃了两个包子') && !isExplicitCommand('我186cm80kg，每天要喝多少蛋白粉合适'), '第一人称陈述和问句不抢答');
ok(parseMeal('我186cm80kg，每天要喝多少蛋白粉合适') === null, '问句不会被本地饮食解析器落成记录');
ok(parseMeal('我中午喝了蛋白粉')?.actions?.[0]?.kind === 'meal', '真正的饮食陈述仍能本地解析');

head('K 撤销快照');
const beforeSnapshot = JSON.stringify({ weekPlan: state.weekPlan, profile: state.profile, sheets: state.sheets });
applyCoachActions(state, parseCommand('以后不要有氧', state).actions);
ok(JSON.stringify({ weekPlan: state.weekPlan, profile: state.profile, sheets: state.sheets }) === beforeSnapshot, 'apply 后原 state 仍可作撤销快照');

head('M 教练改计划默认长期');
const m1 = parseCommand('周三改成背', state);
ok(m1.ok && m1.actions[0].scope === 'longterm', '「周三改成背」默认长期');
const m1Next = applyCoachActions(state, m1.actions, { scope: 'longterm' });
ok(m1Next.profile.dayAreas?.['3'] === '背', '档案记下周三练背');
ok(m1Next.framework !== state.framework, '框架按新档案重排');
const m2 = parseCommand('这周三改成背', state);
ok(m2.ok && m2.actions[0].scope === 'week', '「这周三」只改本周');
const m3 = parseCommand('不要有氧', state);
ok(m3.ok && m3.actions[0].scope === 'longterm', '「不要有氧」默认长期');
const m4 = parseCommand('这周不要有氧', state);
ok(m4.ok && m4.actions[0].scope === 'week', '「这周不要有氧」只改本周');
const m5 = parseCommand('明天改成背', state);
ok(m5.ok && m5.actions[0].scope === 'week', '「明天」只改当天');
const m6 = applyCoachActions(state, m1.actions, { scope: 'week' });
ok(m6.profile === state.profile, '界面上切到「只改本周」时档案不动');
const m7 = applyCoachActions(state, m2.actions, { scope: 'longterm' });
ok(m7.profile.dayAreas?.['3'] === '背', '界面上切到「以后都这样」时按长期落地');

console.log(`\n${fail ? '✗' : '✓'} coach: ${pass} passed, ${fail} failed`);
if (fail)
    process.exit(1);
