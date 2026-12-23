/**
 * 登录时的同步决策：只看四件事——
 * 本机有没有数据、云端有没有数据、云端在我们上次同步之后有没有变、本机有没有未上传的改动。
 *
 * 返回：
 * - 'pull'     云端更新了、本机没动过 → 拉回云端；
 * - 'push'     本机有改动、云端没变 → 上传本机；
 * - 'conflict' 两边都动过 → App 先把本机未同步的那份备份，再按云端对齐（不再弹窗问用户）；
 * - 'none'     不需要动作。
 *
 * 老版本没有 dirty 标记（dirtyKnown=false）：云端没变时上传本机是安全的；
 * 云端变了就不能猜，按冲突处理。
 */
export function decideSync({ localHas, cloudHas, cloudChanged = true, dirtyKnown = false, localDirty = false }) {
    if (!cloudHas)
        return localHas ? 'push' : 'none';
    if (!localHas)
        return 'pull';
    if (dirtyKnown) {
        if (!localDirty)
            return cloudChanged ? 'pull' : 'none';
        return cloudChanged ? 'conflict' : 'push';
    }
    return cloudChanged ? 'conflict' : 'push';
}
