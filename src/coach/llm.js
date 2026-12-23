import { requestJson, sessionToken } from '../api/account.js';
import { buildCoachContext } from './context.js';

/** 本地先拦一道红旗：命中就直接给就医提示，不等模型。 */
const RED_FLAGS = /麻木|发麻|放射|夜间痛|痛醒|肿|发热|发烧|外伤|扭伤|摔|卡住|锁住|完全不能|无法负重|使不上力|大小便/;

export function redFlagOf(text) {
    return RED_FLAGS.test(String(text ?? ''));
}

export async function askCoach(state, text, history = []) {
    const context = buildCoachContext(state, text);
    return requestJson('/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ text, context, history })
    });
}

/** 先让模型判断：这是咨询、记饮食、记训练、记体重还是改计划 */
export async function routeCoach(state, text, history = []) {
    const context = buildCoachContext(state, text);
    return requestJson('/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ text, context, history, mode: 'route' })
    });
}

/**
 * 工具模式：模型自己决定调哪个工具，返回 tool_calls。
 * 服务端不执行，交给前端校验、预览、确认。
 */
export async function routeTools(state, text, history = []) {
    const context = buildCoachContext(state, text);
    return requestJson('/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ text, context, history, mode: 'tools' })
    });
}

export function readAiStatus() {
    // 游客/未登录时后端会回 401，控制台一片红、页面还写「连不上后端」。
    // 这种情况干脆不问，直接告诉页面「要登录」，本机命令照常可用。
    let token = null;
    try {
        token = sessionToken();
    }
    catch {
        token = null;
    }
    if (!token)
        return Promise.resolve({ ready: false, loggedIn: false, pro: false, remaining: 0, limit: 0 });
    return requestJson('/ai/status');
}

export function aiErrorText(error) {
    const status = error?.status;
    if (status === 401)
        return '登录过期了，重新登录再用 AI。';
    if (status === 402)
        return 'AI 问答是 Pro 权益：升级后可用；本机命令改计划仍然免费。';
    if (status === 429)
        return '今天问得有点多了，明天再聊；这段时间本机改计划、记训练都不受影响。';
    if (status === 503)
        return 'AI 还没配置好，先用本机命令；改计划、记训练、记体重都不受影响。';
    if (status === 504)
        return 'AI 这次没来得及回答，稍后再试。';
    return error?.message || 'AI 暂时不可用，稍后再试。';
}
