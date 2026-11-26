/**
 * 开发环境的演示数据：地址带 ?__demo=1 时写入本机存档，正式构建里这段不会执行。
 * 生成 6 周、每周 3 练的逐组记录（覆盖五个部位），再补上体重打卡、几次有氧和两天饮食，
 * 让个人页、记录页、趋势页、饮食页都有内容可看。
 */
import { initialState, saveState } from '../store.js';

const PARTS = ['chest', 'back', 'legs', 'shoulders', 'arms'];

/** base 是起始重量（每手动作就是每手），step 是每周加的量 */
const EXERCISES = {
    chest: [
        { id: 'bench-press', base: 60, step: 2.5, weighted: true, reps: [8, 8, 6] },
        { id: 'incline-db-press', base: 22, step: 1, weighted: true, reps: [10, 10, 8] },
        { id: 'machine-chest-press', base: 50, step: 2.5, weighted: true, reps: [12, 10, 10] },
        { id: 'cable-fly', base: 15, step: 0.5, weighted: true, reps: [12, 12, 12] },
        { id: 'push-up', base: 0, step: 0, weighted: false, reps: [18, 15, 12] }
    ],
    back: [
        { id: 'lat-pulldown', base: 55, step: 2.5, weighted: true, reps: [10, 10, 8] },
        { id: 'bb-row', base: 50, step: 2.5, weighted: true, reps: [8, 8, 6] },
        { id: 'seated-cable-row', base: 45, step: 2.5, weighted: true, reps: [12, 10, 10] },
        { id: 'one-arm-db-row', base: 24, step: 1, weighted: true, reps: [10, 10, 8] }
    ],
    legs: [
        { id: 'back-squat', base: 80, step: 5, weighted: true, reps: [6, 6, 5] },
        { id: 'leg-press', base: 120, step: 5, weighted: true, reps: [10, 10, 8] },
        { id: 'rdl', base: 70, step: 5, weighted: true, reps: [8, 8, 6] },
        { id: 'leg-curl', base: 35, step: 2.5, weighted: true, reps: [12, 10, 10] },
        { id: 'hip-thrust', base: 90, step: 5, weighted: true, reps: [10, 10, 8] }
    ],
    shoulders: [
        { id: 'overhead-press', base: 35, step: 1.5, weighted: true, reps: [8, 8, 6] },
        { id: 'lateral-raise', base: 10, step: 0.5, weighted: true, reps: [12, 12, 10] },
        { id: 'rear-del-fly', base: 8, step: 0.5, weighted: true, reps: [15, 12, 12] },
        { id: 'face-pull', base: 20, step: 1, weighted: true, reps: [15, 15, 12] }
    ],
    arms: [
        { id: 'db-curl', base: 12, step: 0.5, weighted: true, reps: [12, 10, 10] },
        { id: 'cable-triceps-pushdown', base: 25, step: 1, weighted: true, reps: [12, 12, 10] },
        { id: 'hammer-curl', base: 14, step: 0.5, weighted: true, reps: [10, 10, 8] },
        { id: 'overhead-extension', base: 20, step: 1, weighted: true, reps: [12, 10, 10] }
    ]
};

const pad = (n) => String(n).padStart(2, '0');

function dateDaysAgo(days) {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function stampFor(days, minuteOffset) {
    const d = new Date();
    d.setDate(d.getDate() - days);
    d.setHours(19, 0, 0, 0);
    d.setMinutes(d.getMinutes() + minuteOffset);
    return d.toISOString();
}

function buildLogs() {
    const logs = [];
    // 6 周 × 每周 3 练：越近的日期排前面，重量按周递增，个人页才看得到「最近突破」
    for (let week = 0; week < 6; week += 1) {
        for (let session = 0; session < 3; session += 1) {
            const part = PARTS[(week * 3 + session) % PARTS.length];
            const daysAgo = week * 7 + [2, 4, 6][session];
            const date = dateDaysAgo(daysAgo);
            let minute = 0;
            for (const exercise of EXERCISES[part]) {
                const weight = exercise.weighted
                    ? Math.round((exercise.base + exercise.step * (5 - week)) * 10) / 10
                    : null;
                for (let setIdx = 0; setIdx < exercise.reps.length; setIdx += 1) {
                    const reps = exercise.reps[setIdx];
                    logs.push({
                        slotId: `demo-${date}-${exercise.id}-${setIdx}`,
                        sheetId: `demo-${date}`,
                        exId: exercise.id,
                        date,
                        setIdx,
                        weightKg: weight,
                        reps,
                        targetReps: reps,
                        rpe: 8,
                        toFailure: false,
                        ts: stampFor(daysAgo, minute)
                    });
                    minute += 4;
                }
            }
        }
    }
    return logs;
}

function buildMeasures() {
    return Array.from({ length: 8 }, (_, i) => ({
        id: `demo-measure-${i}`,
        date: dateDaysAgo(i * 7 + 1),
        weightKg: Math.round((76.4 + i * 0.22) * 10) / 10,
        waistCm: Math.round((82.5 + i * 0.25) * 10) / 10,
        note: ''
    }));
}

function buildActivities() {
    return [
        { id: 'demo-act-1', date: dateDaysAgo(1), name: '坡度快走', kind: 'walk', minutes: 35, note: '', areas: [], exIds: [], ts: stampFor(1, 0) },
        { id: 'demo-act-2', date: dateDaysAgo(4), name: '椭圆机', kind: 'cardio', minutes: 30, note: '', areas: [], exIds: ['elliptical'], ts: stampFor(4, 0) },
        { id: 'demo-act-3', date: dateDaysAgo(8), name: '周末爬山', kind: 'sport', minutes: 95, note: '', areas: [], exIds: [], ts: stampFor(8, 0) },
        { id: 'demo-act-4', date: dateDaysAgo(11), name: '动感单车', kind: 'cardio', minutes: 40, note: '', areas: [], exIds: ['bike'], ts: stampFor(11, 0) }
    ];
}

function meal(id, date, slot, name, kcal, proteinG, carbsG, fatG) {
    const hour = slot === 'breakfast' ? 8 : slot === 'lunch' ? 12 : slot === 'dinner' ? 19 : 15;
    return {
        id,
        date,
        slot,
        name,
        note: '',
        kcal,
        proteinG,
        carbsG,
        fatG,
        sugarG: null,
        sodiumMg: null,
        fiberG: null,
        calciumMg: null,
        ironMg: null,
        potassiumMg: null,
        vitaminDMcg: null,
        vitaminB12Mcg: null,
        magnesiumMg: null,
        ts: new Date(`${date}T${pad(hour)}:10:00`).toISOString()
    };
}

function buildMeals() {
    return [
        meal('demo-meal-1', dateDaysAgo(0), 'breakfast', '燕麦鸡蛋餐', 480, 28, 52, 15),
        meal('demo-meal-2', dateDaysAgo(0), 'lunch', '鸡胸糙米饭', 620, 48, 68, 14),
        meal('demo-meal-3', dateDaysAgo(0), 'dinner', '牛排配土豆', 720, 52, 55, 28),
        meal('demo-meal-4', dateDaysAgo(1), 'breakfast', '酸奶全麦面包', 430, 22, 55, 12),
        meal('demo-meal-5', dateDaysAgo(1), 'lunch', '牛肉意面', 680, 42, 82, 18),
        meal('demo-meal-6', dateDaysAgo(1), 'dinner', '三文鱼沙拉', 540, 38, 26, 30)
    ];
}

export function buildDemoState() {
    const base = initialState();
    return {
        ...base,
        onboardingDone: true,
        profile: {
            ...base.profile,
            sex: 'male',
            age: 29,
            heightCm: 178,
            weightKg: 76.4,
            bodyFatPct: 16.5,
            experienceYears: 3,
            injuries: [],
            injuriesAnswered: true,
            commercialGym: true,
            sessionMinutes: 60,
            goalWish: '穿衣有型',
            sleepHours: 7,
            dailySteps: 8000,
            noCardio: false,
            homeOnly: false
        },
        setLogs: buildLogs(),
        measureLogs: buildMeasures(),
        activityLogs: buildActivities(),
        mealLogs: buildMeals()
    };
}

/** 只认 ?__demo=1：写完存档就把参数从地址里摘掉，避免之后每次刷新都覆盖 */
export function seedDemoIfRequested() {
    if (typeof window === 'undefined')
        return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('__demo') !== '1')
        return;
    saveState(buildDemoState());
    params.delete('__demo');
    const query = params.toString();
    const url = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    window.history.replaceState(null, '', url);
}
