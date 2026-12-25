/**
 * 按「运动方式」与「训练目标」对全部动作/活动做统一分类与严格过滤。
 * 核心规则：
 * 1. 用户没有选择「健身房（gym）」时，不出现需要健身房大型器械的动作；
 * 2. 用户只选「减脂（lean）」而未选「健美/塑形（aesthetics）」时，不出现纯肌肥大孤立训练动作；
 * 3. 球类专项（篮球、足球、网球等）、慢跑/快走、游泳、太极/散步、骑行/爬山等均归入各自运动方式。
 */

export const TRAINING_MODES = [
    { id: 'gym', label: '健身房', hint: '增肌、塑形、功能性力量' },
    { id: 'home', label: '居家自重', hint: '徒手、哑铃、弹力带' },
    { id: 'run', label: '跑步 / 快走', hint: '减脂、心肺、耐力' },
    { id: 'sport', label: '球类专项', hint: '篮球、足球、羽网乒排' },
    { id: 'swim', label: '游泳', hint: '关节养护、减脂、心肺' },
    { id: 'taichi', label: '太极 / 散步', hint: '温和、康复期、久坐族' },
    { id: 'cycle', label: '骑行 / 爬山', hint: '减脂、下肢耐力、关节养护' }
];

const GYM_EQUIPMENT = ['杠铃', '固定器械', '史密斯', '龙门架', '绳索', '腿举', '哈克', '坐姿器械', '器械'];
const HOME_EQUIPMENT = ['自重', '哑铃', '弹力带', '引体杆', '壶铃', '无', '瑜伽垫', '跳绳'];

const RUN_KEYWORDS = ['跑步', '慢跑', '快走', '冲刺', '变速跑', '间歇跑', '慢走'];
const SPORT_KEYWORDS = ['篮球', '足球', '网球', '羽毛球', '乒乓', '排球', '折返', '灵敏', '跳投', '纵跳', '箱跳'];
const SWIM_KEYWORDS = ['游泳', '自由泳', '蛙泳', '仰泳', '蝶泳', '水中'];
const TAICHI_KEYWORDS = ['太极', '八段锦', '散步', '站桩', '拉伸', '活动度', '呼吸', '猫牛', '胸椎'];
const CYCLE_KEYWORDS = ['骑行', '单车', '爬山', '徒步', '登山', '椭圆机', '踏步'];

const HYPERTROPHY_ISOLATION_KEYWORDS = [
    '弯举', '下压', '飞鸟', '夹胸', '侧平举', '前平举', '提踵', '臂屈伸',
    '腿屈伸', '腿弯举', '卷腹机', '面拉', '耸肩', '腕弯举', '绳索夹', '单臂绳索'
];

function eqList(ex) {
    return Array.isArray(ex?.equipment) ? ex.equipment : [];
}

function textOf(ex) {
    return `${ex?.name ?? ''} ${ex?.id ?? ''} ${ex?.sport ?? ''} ${ex?.category ?? ''} ${(ex?.muscles ?? []).join(' ')}`;
}

/**
 * 判断某个动作属于哪些运动方式（可多选）。
 */
export function modesOfExercise(ex) {
    if (Array.isArray(ex?.modes) && ex.modes.length) {
        return ex.modes;
    }
    const modes = new Set();
    const eq = eqList(ex);
    const text = textOf(ex);
    const pattern = ex?.pattern ?? '';

    const needsGym = eq.some((item) => GYM_EQUIPMENT.some((g) => item.includes(g)));
    const canHome = eq.length === 0 || eq.every((item) => HOME_EQUIPMENT.some((h) => item.includes(h)));

    if (RUN_KEYWORDS.some((k) => text.includes(k))) modes.add('run');
    if (SPORT_KEYWORDS.some((k) => text.includes(k))) modes.add('sport');
    if (SWIM_KEYWORDS.some((k) => text.includes(k))) modes.add('swim');
    if (TAICHI_KEYWORDS.some((k) => text.includes(k))) modes.add('taichi');
    if (CYCLE_KEYWORDS.some((k) => text.includes(k))) modes.add('cycle');

    // 有氧与复合活动默认可归入跑步/居家或对应专项
    if (pattern === 'cardio' && modes.size === 0) {
        modes.add('run');
        if (canHome) modes.add('home');
    }

    if (needsGym) {
        modes.add('gym');
    } else if (canHome) {
        // 哑铃/自重动作在健身房和居家都可以做
        if (pattern !== 'cardio' || modes.size === 0) {
            modes.add('home');
            modes.add('gym');
        }
    }

    if (modes.size === 0) {
        modes.add(needsGym ? 'gym' : 'home');
    }
    return Array.from(modes);
}

/**
 * 判断动作是否属于纯「肌肥大孤立训练」（健美塑形向）。
 * 这类动作在用户「只选减脂、不选健美/塑形」时会被过滤掉。
 */
export function isHypertrophyOnly(ex) {
    if (ex?.goalTag === 'hypertrophy') return true;
    const text = textOf(ex);
    const kind = ex?.kind ?? '';
    const pattern = ex?.pattern ?? '';
    if (pattern === 'cardio' || pattern === 'mobility' || pattern === 'warmup') return false;
    if (kind === 'compound' || ex?.heavy) return false;
    if (kind === 'isolation') return true;
    return HYPERTROPHY_ISOLATION_KEYWORDS.some((k) => text.includes(k));
}

/**
 * 判断动作适合哪些训练目标。
 */
export function goalFitOfExercise(ex) {
    const fits = new Set(['fitness']);
    const pattern = ex?.pattern ?? '';
    const kind = ex?.kind ?? '';
    const text = textOf(ex);
    const hyper = isHypertrophyOnly(ex);

    if (hyper) {
        fits.clear();
        fits.add('aesthetics');
        return Array.from(fits);
    }

    if (kind === 'compound' || ex?.heavy) {
        fits.add('strength');
        fits.add('aesthetics');
        fits.add('lean');
        fits.add('performance');
    }

    if (pattern === 'cardio' || RUN_KEYWORDS.some((k) => text.includes(k)) || CYCLE_KEYWORDS.some((k) => text.includes(k)) || SWIM_KEYWORDS.some((k) => text.includes(k))) {
        fits.add('lean');
        fits.add('performance');
        fits.add('fitness');
    }

    if (SPORT_KEYWORDS.some((k) => text.includes(k))) {
        fits.add('performance');
        fits.add('lean');
    }

    if (TAICHI_KEYWORDS.some((k) => text.includes(k)) || SWIM_KEYWORDS.some((k) => text.includes(k))) {
        fits.add('rehab');
        fits.add('fitness');
    }

    return Array.from(fits);
}

/**
 * 提取用户当前选择的训练方式集合。
 */
export function selectedPathsOf(profile) {
    const raw = profile?.trainingPaths ?? profile?.paths ?? [];
    if (Array.isArray(raw) && raw.length) return raw;
    if (profile?.homeOnly || profile?.place === 'home') return ['home'];
    return [];
}

/**
 * 提取用户当前选择的目标 key 列表。
 */
export function selectedGoalsOf(profile) {
    const keys = [];
    if (Array.isArray(profile?.goalKeys)) {
        keys.push(...profile.goalKeys);
    }
    if (Array.isArray(profile?.goals)) {
        profile.goals.forEach((g) => {
            const k = typeof g === 'string' ? g : g?.kindKey ?? g?.key;
            if (k) keys.push(k);
        });
    }
    const primary = profile?.goal?.kindKey ?? profile?.goalKey;
    if (primary) keys.push(primary);
    return Array.from(new Set(keys.filter(Boolean)));
}

/**
 * 核心过滤函数：按用户的运动方式 + 目标过滤动作池。
 */
export function filterExercisesForProfile(list, profile) {
    const items = Array.isArray(list) ? list : [];
    const paths = selectedPathsOf(profile);
    const goals = selectedGoalsOf(profile);

    const hasGym = paths.length === 0 ? true : paths.includes('gym');
    const wantsAesthetics = goals.includes('aesthetics');
    const leanOnly = goals.length > 0 && goals.includes('lean') && !wantsAesthetics;

    return items.filter((ex) => {
        const modes = modesOfExercise(ex);

        // 规则 1：用户没选「健身房」，禁止出现需要健身房器械的动作
        if (!hasGym) {
            const gymOnly = modes.length === 1 && modes[0] === 'gym';
            const eq = eqList(ex);
            const hasGymEq = eq.some((item) => GYM_EQUIPMENT.some((g) => item.includes(g)));
            if (gymOnly || hasGymEq) return false;
        }

        // 若明确选了运动方式，至少命中其一
        if (paths.length > 0 && !modes.some((m) => paths.includes(m))) {
            return false;
        }

        // 规则 2：用户只想减脂（未选健美/塑形），禁止出现纯肌肥大孤立训练动作
        if (leanOnly && isHypertrophyOnly(ex)) {
            return false;
        }

        return true;
    });
}
