// 动作检查的能力边界：哪些动作能自动计数、哪些只做通用角度检查、哪些不适合。
// 参考 Exercise-Correction（MIT）按动作单独建模的思路，先在这里把“能测什么”说清楚。

export const POSE_SUPPORT = {
  full: '专属检测',
  limited: '通用检测',
  none: '不支持自动计数',
};

const PROFILES = {
  squat: {
    mode: 'rep',
    profile: 'squat',
    view: 'side',
    support: 'full',
    label: '计数 + 深度 / 躯干 / 站距',
  },
  lunge: {
    mode: 'rep',
    profile: 'lunge',
    view: 'side',
    support: 'full',
    label: '计数 + 前膝角度 / 膝过脚尖',
  },
  biceps: {
    mode: 'rep',
    profile: 'curl',
    view: 'side',
    support: 'full',
    label: '计数 + 上臂 / 顶端 / 后仰',
  },
  plank: {
    mode: 'hold',
    profile: 'plank',
    view: 'side',
    support: 'full',
    label: '保持时间 + 身体直线',
  },
};

const LIMITED_PATTERNS = new Set([
  'hinge',
  'hipThrust',
  'horizontalPush',
  'verticalPush',
  'horizontalPull',
  'verticalPull',
  'chestIso',
  'shoulderIso',
  'triceps',
  'calfRaise',
]);

const NONE_PATTERNS = new Set(['legIso', 'core', 'cardio', 'powerClean', 'powerPull']);

const GENERIC = {
  mode: 'rep',
  profile: 'generic',
  view: 'side',
  support: 'limited',
  label: '通用检测：只测手腕轨迹和关节角度，不判断动作种类',
};

const UNSUPPORTED = {
  mode: 'none',
  profile: 'none',
  view: 'side',
  support: 'none',
  label: '当前机位不支持自动计数，建议手动记录',
};

/** 拿一个动作对象，返回检测方式、专属程度和机位要求 */
export function poseProfile(exercise) {
  if (!exercise) return UNSUPPORTED;
  if (exercise.id === 'plank' || /平板支撑/.test(exercise.name ?? '')) return PROFILES.plank;
  const pattern = exercise.pattern;
  if (pattern === 'squat') return PROFILES.squat;
  if (pattern === 'lunge') return PROFILES.lunge;
  if (pattern === 'biceps') return PROFILES.biceps;
  if (LIMITED_PATTERNS.has(pattern)) return GENERIC;
  if (NONE_PATTERNS.has(pattern)) return UNSUPPORTED;
  return GENERIC;
}

export function canAutoDetect(exercise) {
  return poseProfile(exercise).support !== 'none';
}
