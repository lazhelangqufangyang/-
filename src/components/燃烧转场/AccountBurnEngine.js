/**
 * 两阶段高精细有机火焰燃烧转场引擎（无像素方块感）
 * Phase 1 (0 → 0.56): 火焰从右下向左上有机吞噬整屏开场页，化作焦黑余烬幕布
 * Peak (0.56):        触发 onPeak()，立刻卸载开场页露出底层真实应用
 * Phase 2 (0.56 → 1): 焦黑幕布从中心向外有机烧穿透明，露出已经就绪的真实应用
 */

function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y) {
  let v = 0;
  let amp = 0.52;
  let freq = 1;
  for (let i = 0; i < 4; i += 1) {
    v += amp * smoothNoise(x * freq, y * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return v;
}

export class AccountBurnEngine {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.duration = options.duration ?? 1500;
    this.onPeak = options.onPeak ?? null;
    this.onComplete = options.onComplete ?? null;
    this.peakFired = false;
    this.running = false;
    this.raf = 0;
    this.sparks = [];
    this.w = 0;
    this.h = 0;
    this.nw = 0;
    this.nh = 0;
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    this.w = Math.max(1, Math.round(rect.width || window.innerWidth));
    this.h = Math.max(1, Math.round(rect.height || window.innerHeight));
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const scale = Math.min(1, 260 / Math.max(this.w, this.h));
    this.nw = Math.max(96, Math.round(this.w * scale));
    this.nh = Math.max(96, Math.round(this.h * scale));
    this.coverMap = new Float32Array(this.nw * this.nh);
    this.revealMap = new Float32Array(this.nw * this.nh);

    for (let y = 0; y < this.nh; y += 1) {
      const ny = y / this.nh;
      for (let x = 0; x < this.nw; x += 1) {
        const nx = x / this.nw;
        const n1 = fbm(nx * 5.0 + 1.3, ny * 6.2 + 0.7);
        const n2 = fbm(nx * 5.6 + 4.1, ny * 5.8 + 2.9);
        // 吞噬场：从右下蔓延到左上
        const dCover = (1 - nx) * 0.45 + (1 - ny) * 0.55;
        this.coverMap[y * this.nw + x] = dCover * 0.76 + n1 * 0.42;
        // 烧穿场：从中心向外有机扩散
        const dx = nx - 0.5;
        const dy = ny - 0.5;
        const dReveal = Math.sqrt(dx * dx + dy * dy) * 1.42;
        this.revealMap[y * this.nw + x] = dReveal * 0.72 + n2 * 0.44;
      }
    }

    this.off = document.createElement('canvas');
    this.off.width = this.nw;
    this.off.height = this.nh;
    this.offCtx = this.off.getContext('2d');
    this.imgData = this.offCtx.createImageData(this.nw, this.nh);
  }

  spawnSparks(map, front, count = 8) {
    for (let i = 0; i < count; i += 1) {
      const sx = Math.random() * this.nw;
      const sy = Math.random() * this.nh;
      const val = map[Math.floor(sy) * this.nw + Math.floor(sx)];
      if (Math.abs(val - front) < 0.06) {
        this.sparks.push({
          x: (sx / this.nw) * this.w,
          y: (sy / this.nh) * this.h,
          vx: (Math.random() - 0.5) * 48,
          vy: -42 - Math.random() * 98,
          life: 1,
          decay: 0.75 + Math.random() * 0.9,
          size: 1.2 + Math.random() * 2.4,
          hot: Math.random() > 0.4
        });
      }
    }
    if (this.sparks.length > 160) {
      this.sparks.splice(0, this.sparks.length - 160);
    }
  }

  renderFrame(progress) {
    const t = Math.min(1, Math.max(0, progress));
    const data = this.imgData.data;
    const peak = 0.56;

    let activeMap = this.coverMap;
    let front = 0;

    if (t < peak) {
      // Phase 1: 吞噬开场页（未烧到=透明，烧前沿=白热火焰→橙红余烬→焦黑，已烧过=实心焦黑幕布）
      const p1 = t / peak;
      const eased = p1 < 0.5 ? 2 * p1 * p1 : 1 - Math.pow(-2 * p1 + 2, 2) / 2;
      front = eased * 1.48 - 0.14;
      activeMap = this.coverMap;

      for (let i = 0; i < activeMap.length; i += 1) {
        const d = activeMap[i] - front;
        const idx = i * 4;
        if (d > 0.045) {
          // 还没烧到：透明露出开场页
          data[idx] = 0; data[idx + 1] = 0; data[idx + 2] = 0; data[idx + 3] = 0;
        } else if (d > 0.0) {
          // 最外侧橙红火焰前锋
          const k = d / 0.045;
          data[idx] = 255;
          data[idx + 1] = Math.round(115 + 115 * (1 - k));
          data[idx + 2] = Math.round(24 + 160 * Math.pow(1 - k, 2));
          data[idx + 3] = Math.round(255 * Math.min(1, (1 - k) * 1.6));
        } else if (d > -0.05) {
          // 余烬过渡到焦黑
          const k = (-d) / 0.05;
          data[idx] = Math.round(255 - 236 * k);
          data[idx + 1] = Math.round(112 - 98 * k);
          data[idx + 2] = Math.round(24 - 12 * k);
          data[idx + 3] = 255;
        } else {
          // 已经烧黑：实心深曜石幕布（遮住开场页）
          data[idx] = 10; data[idx + 1] = 11; data[idx + 2] = 14; data[idx + 3] = 255;
        }
      }
    } else {
      // Phase 2: 此时开场页已在 onPeak() 瞬间移除，焦黑幕布从中心向外烧穿，露出真实应用！
      const p2 = (t - peak) / (1 - peak);
      const eased = 1 - Math.pow(1 - p2, 2.2);
      front = eased * 1.46 - 0.1;
      activeMap = this.revealMap;

      for (let i = 0; i < activeMap.length; i += 1) {
        const d = activeMap[i] - front;
        const idx = i * 4;
        if (d < -0.025) {
          // 烧穿处：透明，直接露出真实应用
          data[idx] = 0; data[idx + 1] = 0; data[idx + 2] = 0; data[idx + 3] = 0;
        } else if (d < 0.014) {
          // 白热火焰内芯
          const k = 1 - (d + 0.025) / 0.039;
          data[idx] = 255;
          data[idx + 1] = Math.round(188 + 62 * (1 - k));
          data[idx + 2] = Math.round(70 + 135 * (1 - k));
          data[idx + 3] = Math.round(255 * Math.min(1, (d + 0.025) / 0.016));
        } else if (d < 0.058) {
          // 橙红余烬边
          const k = (d - 0.014) / 0.044;
          data[idx] = Math.round(255 - 145 * k);
          data[idx + 1] = Math.round(120 - 102 * k);
          data[idx + 2] = Math.round(26 - 18 * k);
          data[idx + 3] = 255;
        } else {
          // 尚未烧穿的焦黑幕布
          data[idx] = 10; data[idx + 1] = 11; data[idx + 2] = 14; data[idx + 3] = 255;
        }
      }
    }

    this.offCtx.putImageData(this.imgData, 0, 0);
    this.ctx.clearRect(0, 0, this.w, this.h);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    this.ctx.drawImage(this.off, 0, 0, this.w, this.h);

    if (t < 0.94) this.spawnSparks(activeMap, front, 10);
    for (let i = this.sparks.length - 1; i >= 0; i -= 1) {
      const sp = this.sparks[i];
      sp.x += sp.vx * 0.016;
      sp.y += sp.vy * 0.016;
      sp.vx += (Math.random() - 0.5) * 4;
      sp.life -= sp.decay * 0.016;
      if (sp.life <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      this.ctx.save();
      this.ctx.globalAlpha = Math.max(0, sp.life);
      const grad = this.ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, sp.size * 2.5);
      grad.addColorStop(0, sp.hot ? '#fff4cc' : '#ff9f43');
      grad.addColorStop(0.45, '#ff5e1a');
      grad.addColorStop(1, 'rgba(255, 60, 0, 0)');
      this.ctx.fillStyle = grad;
      this.ctx.beginPath();
      this.ctx.arc(sp.x, sp.y, sp.size * 2.5, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.peakFired = false;
    this.sparks = [];
    const t0 = performance.now();
    const tick = (now) => {
      if (!this.running) return;
      const p = (now - t0) / this.duration;
      if (!this.peakFired && p >= 0.56) {
        this.peakFired = true;
        this.onPeak?.();
      }
      this.renderFrame(p);
      if (p < 1) {
        this.raf = requestAnimationFrame(tick);
      } else {
        this.running = false;
        this.ctx.clearRect(0, 0, this.w, this.h);
        this.onComplete?.();
      }
    };
    this.raf = requestAnimationFrame(tick);
  }

  destroy() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
}
