import { requestJson } from '../api/account.js';

/** 把压缩后的 data URL 交给后端，由服务端视觉模型识别并夹一遍数值 */
export function recognizeMeal(image, note = '') {
    return requestJson('/ai/meal-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ image, note })
    });
}

export function photoErrorText(error) {
    const status = error?.status;
    if (status === 401)
        return '登录过期了，重新登录再拍。';
    if (status === 402)
        return '拍照估热量是 Pro 权益：升级后可用；手动记一餐仍然免费。';
    if (status === 413)
        return '照片太大了，压缩后再试。';
    if (status === 422)
        return error?.message || '这张图没看清，换一张光线更好的、把餐盘拍全。';
    if (status === 429)
        return error?.message || '今天的拍照次数用完了，明天再来；手动记一餐不受影响。';
    if (status === 503)
        return '拍照估算还没配置，先手动记这一餐。';
    if (status === 504)
        return '这张图看得有点久，稍后再试。';
    return error?.message || '拍照估算暂时不可用，先手动记。';
}
