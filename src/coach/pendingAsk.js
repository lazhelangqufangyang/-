/**
 * 饮食页 → 教练页的交接。
 * 用模块变量而不是 location.hash/sessionStorage：哈希会被路由规范化抹掉，
 * 而 StrictMode 会把 render 跑两遍，读一次就清空的话第二遍就取不到了。
 */
let pending = '';
let pendingPhoto = false;

export function setPendingAsk(text) {
    pending = text || '';
}

/** 饮食页「拍照估热量」：只带一个“到了教练页先拍照”的意图，不传图片 */
export function setPendingPhoto() {
    pending = '';
    pendingPhoto = true;
}

/** 只读不清：可以安全地在 render 里调用多次 */
export function peekPendingAsk() {
    return pending;
}

export function peekPendingPhoto() {
    return pendingPhoto;
}

/** 挂载之后再清，避免下一次进教练页又把这句/这个意图填进去 */
export function clearPendingAsk() {
    pending = '';
}

export function clearPendingPhoto() {
    pendingPhoto = false;
}
