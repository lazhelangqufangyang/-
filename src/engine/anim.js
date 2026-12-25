/**
 * 动作姿态插值与画布越界检查工具（兼容 qa/anim-test.js 与 qa/engine-test.js）。
 * 如果具体动作的 teach 数据没有定义骨架坐标（start/end），会安全返回空问题列表。
 */

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

/** 线性插值两个姿态对象 */
export function lerpPose(a, b, k = 0.5) {
  if (!a || !b) return a ?? b ?? {};
  const t = Math.max(0, Math.min(1, Number(k) || 0));
  const out = { ...a };
  for (const key of Object.keys(b)) {
    const va = a[key];
    const vb = b[key];
    if (isNum(va) && isNum(vb)) {
      out[key] = va + (vb - va) * t;
    } else if (Array.isArray(va) && Array.isArray(vb) && va.length === 2 && vb.length === 2 && isNum(va[0]) && isNum(vb[0])) {
      out[key] = [va[0] + (vb[0] - va[0]) * t, va[1] + (vb[1] - va[1]) * t];
    } else if (va && vb && typeof va === 'object' && typeof vb === 'object') {
      out[key] = lerpPose(va, vb, t);
    } else if (t >= 0.5) {
      out[key] = vb;
    }
  }
  return out;
}

/** 检查姿态关键点是否越出标准归一化画布 [0, 100] x [0, 100] */
export function offscreen(pose, _rig = null, bounds = { minX: 0, maxX: 100, minY: 0, maxY: 100 }) {
  if (!pose || typeof pose !== 'object') return [];
  const problems = [];
  const checkPoint = (name, pt) => {
    if (!Array.isArray(pt) || pt.length < 2 || !isNum(pt[0]) || !isNum(pt[1])) return;
    if (pt[0] < bounds.minX || pt[0] > bounds.maxX || pt[1] < bounds.minY || pt[1] > bounds.maxY) {
      problems.push(`${name}(${Math.round(pt[0])},${Math.round(pt[1])})`);
    }
  };
  for (const [k, v] of Object.entries(pose)) {
    if (Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1])) {
      checkPoint(k, v);
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [sk, sv] of Object.entries(v)) {
        if (Array.isArray(sv) && sv.length === 2 && isNum(sv[0]) && isNum(sv[1])) {
          checkPoint(`${k}.${sk}`, sv);
        }
      }
    }
  }
  return problems;
}

/** 将姿态渲染为简易字符画，供终端调试使用 */
export function asciiPose(pose, _rig = null, w = 24, h = 12) {
  const grid = Array.from({ length: h }, () => Array.from({ length: w }, () => ' '));
  if (pose && typeof pose === 'object') {
    for (const [k, v] of Object.entries(pose)) {
      if (Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1])) {
        const x = Math.max(0, Math.min(w - 1, Math.round((v[0] / 100) * (w - 1))));
        const y = Math.max(0, Math.min(h - 1, Math.round((v[1] / 100) * (h - 1))));
        grid[y][x] = (k[0] || '*').toUpperCase();
      }
    }
  }
  return grid.map((row) => '|' + row.join('') + '|').join('\n');
}
