import { ThinkingOrb } from 'thinking-orbs';

/** 四种状态跟教练正在做的事一一对应，文案也是给用户看的 */
export const ORB_LABELS = {
    composing: '你好，想让我干什么？',
    searching: '搜索中',
    working: '处理中',
    weaving: '编织中'
};

const ORB_ARIA = {
    composing: 'AI 教练在等你开口',
    searching: 'AI 教练搜索中',
    working: 'AI 教练处理中',
    weaving: 'AI 教练正在看照片'
};

/**
 * 教练页的点阵粒子球。尺寸只用 64（欢迎区）和 32（状态行）两档，
 * 动效、深色适配、降低动态都交给 thinking-orbs 自己处理。
 */
export default function CoachOrb({ state = 'composing', size = 64, className = '' }) {
    return (<span className={`coach-orb${className ? ` ${className}` : ''}`} data-state={state}>
      <ThinkingOrb state={state} size={size} theme="light" color="#8a6423" aria-label={ORB_ARIA[state] ?? 'AI 教练'}/>
    </span>);
}
