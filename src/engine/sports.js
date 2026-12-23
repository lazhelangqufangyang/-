/**
 * 「运动」这一类：篮球、足球、网球这些整项运动，练的不是某一块肌肉，也没法拆成「组 × 次数」。
 * 所以它们不放进 EXERCISES：排表、主项、组数那套逻辑一旦认到它们就会算出假的容量。
 * 记录上只记时间（分钟），消耗沿用 burn.js 里按运动名查的 MET。
 *
 * 每个运动带一份 crossTrain：这份运动需要哪些能力、补短板可以做什么健身房/居家动作。
 * 动作 id 都来自动作库（exercises.js / exercises-extra.js / exercises-more.js），
 * 界面把它们当「建议」展示，不是硬排进周计划。
 */
export const SPORTS = [
    {
        id: 'basketball',
        name: '篮球',
        tag: '对抗 · 下肢 · 心肺',
        site: '室内 / 室外',
        crossTrain: {
            needs: '垂直弹跳、侧向灵敏、减速、踝膝稳定、核心抗旋',
            moves: [
                { id: 'power-clean', why: '爆发力：把下肢力量转成起跳高度' },
                { id: 'bulgarian-split-squat', why: '单腿力量：上篮与防守的脚步' },
                { id: 'lateral-lunge', why: '侧向移动：横移防守的发力' },
                { id: 'single-leg-rdl', why: '踝膝稳定：落地缓冲与变向' },
                { id: 'pallof-press', why: '核心抗旋：对抗时的身体稳定' }
            ]
        }
    },
    {
        id: 'football',
        name: '足球',
        tag: '跑动 · 下肢 · 心肺',
        site: '室外',
        crossTrain: {
            needs: '冲刺 / 减速、腘绳肌防伤、核心稳定',
            moves: [
                { id: 'reverse-lunge', why: '减速与变向的下肢控制' },
                { id: 'leg-curl', why: '腘绳肌：冲刺与急停的防伤重点' },
                { id: 'rdl', why: '后链力量：跑动与射门的髋主导发力' },
                { id: 'plank', why: '核心：对抗与护球时的稳定' }
            ]
        }
    },
    {
        id: 'tennis',
        name: '网球',
        tag: '对抗 · 全身 · 反应',
        site: '室内 / 室外',
        crossTrain: {
            needs: '单侧爆发、踝稳定、反应、肩袖稳定',
            moves: [
                { id: 'single-leg-rdl', why: '单侧力量与踝稳定' },
                { id: 'single-leg-calf', why: '踝关节：频繁变向的稳定' },
                { id: 'cable-external-rotation', why: '肩袖：挥拍的肩关节保护' },
                { id: 'cable-rotation', why: '核心旋转：正手反手的转体发力' }
            ]
        }
    },
    {
        id: 'badminton',
        name: '羽毛球',
        tag: '对抗 · 上肢 · 反应',
        site: '室内',
        crossTrain: {
            needs: '单侧爆发、踝稳定、肩袖稳定、核心旋转',
            moves: [
                { id: 'reverse-lunge', why: '前后场移动的下肢发力' },
                { id: 'single-leg-calf', why: '踝关节稳定' },
                { id: 'face-pull', why: '肩袖与上背：挥拍的肩关节保护' },
                { id: 'cable-woodchop', why: '核心旋转：杀球的转体发力' }
            ]
        }
    },
    {
        id: 'table-tennis',
        name: '乒乓球',
        tag: '对抗 · 上肢 · 反应',
        site: '室内',
        crossTrain: {
            needs: '核心旋转、反应、肩袖稳定',
            moves: [
                { id: 'cable-rotation', why: '核心旋转：正手拉球的转体' },
                { id: 'face-pull', why: '肩袖与上背：挥拍的肩关节保护' },
                { id: 'plank', why: '核心：低重心对抗时的稳定' }
            ]
        }
    },
    {
        id: 'volleyball',
        name: '排球',
        tag: '对抗 · 上肢 · 弹跳',
        site: '室内 / 室外',
        crossTrain: {
            needs: '垂直弹跳、肩袖稳定、核心抗旋',
            moves: [
                { id: 'power-clean', why: '爆发力：扣球与拦网的起跳' },
                { id: 'bulgarian-split-squat', why: '单腿力量：起跳与落地' },
                { id: 'cable-external-rotation', why: '肩袖：扣球动作的肩关节保护' },
                { id: 'pallof-press', why: '核心抗旋：空中对抗的稳定' }
            ]
        }
    },
    {
        id: 'swimming',
        name: '游泳',
        tag: '全身 · 心肺 · 低冲击',
        site: '泳池',
        crossTrain: {
            needs: '肩袖 / 肩胛稳定、核心、背',
            moves: [
                { id: 'face-pull', why: '肩胛与肩袖：划水的肩关节保护' },
                { id: 'cable-external-rotation', why: '肩袖稳定' },
                { id: 'lat-pulldown', why: '背：划水的拉力基础' },
                { id: 'hollow-hold', why: '核心：水中的身体流线' }
            ]
        }
    },
    {
        id: 'running',
        name: '跑步 / 慢跑',
        tag: '心肺 · 下肢 · 有氧',
        site: '户外 / 跑步机',
        crossTrain: {
            needs: '髋膝踝稳定、腘绳 / 臀中肌、核心',
            moves: [
                { id: 'single-leg-rdl', why: '髋膝踝稳定：落地支撑' },
                { id: 'hip-bridge', why: '臀肌：蹬地的髋伸展力量' },
                { id: 'side-lying-hip-abduction', why: '臀中肌：稳定骨盆、防膝盖内扣' },
                { id: 'plank', why: '核心：长距离跑的躯干稳定' }
            ]
        }
    },
    {
        id: 'walking',
        name: '快走 / 散步',
        tag: '低冲击 · 下肢 · 日常',
        site: '户外',
        crossTrain: {
            needs: '下肢肌力、平衡、核心',
            moves: [
                { id: 'bodyweight-squat', why: '下肢肌力：坐站起、上下楼的基础' },
                { id: 'standing-calf-raise', why: '小腿与踝：步态的稳定' },
                { id: 'hip-bridge', why: '臀肌：走路时骨盆的稳定' },
                { id: 'bird-dog', why: '平衡与核心：防跌倒的基础' }
            ]
        }
    },
    {
        id: 'tai-chi',
        name: '太极 / 八段锦',
        tag: '低冲击 · 平衡 · 柔韧',
        site: '户外 / 室内',
        crossTrain: {
            needs: '平衡、下肢肌力、柔韧、核心',
            moves: [
                { id: 'bodyweight-squat', why: '下肢肌力：从坐到站的支撑' },
                { id: 'standing-calf-raise', why: '踝与小腿：单腿站立时更稳' },
                { id: 'bird-dog', why: '平衡与核心：防跌倒的关键' },
                { id: 'dead-bug', why: '核心：躯干与四肢的协调' }
            ]
        }
    },
    {
        id: 'hiking',
        name: '爬山 / 徒步',
        tag: '下肢 · 心肺 · 户外',
        site: '户外',
        crossTrain: {
            needs: '下肢肌力、髋膝踝稳定、核心',
            moves: [
                { id: 'bodyweight-squat', why: '下肢肌力：上坡的蹬伸' },
                { id: 'single-leg-rdl', why: '髋膝踝稳定：不平地面的落地' },
                { id: 'plank', why: '核心：负重徒步的躯干稳定' }
            ]
        }
    },
    {
        id: 'cycling',
        name: '骑行',
        tag: '下肢 · 心肺',
        site: '户外 / 室内',
        crossTrain: {
            needs: '股四头 / 臀肌、核心、髋稳定',
            moves: [
                { id: 'bodyweight-squat', why: '股四头与臀：踩踏的伸膝力量' },
                { id: 'hip-bridge', why: '臀肌：坐姿骑行容易弱的部位' },
                { id: 'plank', why: '核心：长时间低姿的躯干稳定' }
            ]
        }
    },
    {
        id: 'martial-arts',
        name: '搏击 / 拳击',
        tag: '全身 · 心肺 · 协调',
        site: '室内',
        crossTrain: {
            needs: '爆发力、核心旋转、肩袖稳定',
            moves: [
                { id: 'power-high-pull', why: '爆发力：出拳与躲闪的发力' },
                { id: 'cable-rotation', why: '核心旋转：出拳的转体' },
                { id: 'face-pull', why: '肩袖：长时间出拳的肩关节保护' }
            ]
        }
    }
];

export const SPORT_NAMES = SPORTS.map((s) => s.name);

export const isSportName = (name) => SPORT_NAMES.includes(name);

/** 按运动名查它的交叉训练建议；找不到就返回 null */
export function crossTrainFor(name) {
    const s = SPORTS.find((x) => x.name === name);
    return s?.crossTrain ?? null;
}

/** 按 id 查运动（球类专项选择用） */
export function sportById(id) {
    return SPORTS.find((x) => x.id === id) ?? null;
}
