import { useEffect, useMemo, useState } from 'react';
import { Check, Pencil, Ruler } from 'lucide-react';
import './body-measurements.css';

const STORAGE_KEY = 'fitplan.bodyMeasures';
const HISTORY_KEY = 'fitplan.bodyMeasures.history';

type HistoryEntry = { date: string; values: Record<string, string> };

function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveHistoryPoint(values: Record<string, string>) {
  const today = todayIso();
  const prev = loadHistory().filter((e) => e.date !== today);
  const next = [...prev, { date: today, values }].slice(-30);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export type BodyMeasurements = {
  heightCm?: number | null;
  weightKg?: number | null;
  bodyFatPct?: number | null;
  waistCm?: number | null;
  armCm?: number | null;
  chestCm?: number | null;
  hipCm?: number | null;
  thighCm?: number | null;
  calfCm?: number | null;
  updatedAt?: string;
};

type FieldDef = {
  key: keyof BodyMeasurements;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  placeholder: string;
};

const CORE_FIELDS: FieldDef[] = [
  { key: 'heightCm', label: '身高', unit: 'cm', min: 100, max: 230, step: 0.5, placeholder: '175' },
  { key: 'weightKg', label: '体重', unit: 'kg', min: 30, max: 220, step: 0.1, placeholder: '70' },
  { key: 'bodyFatPct', label: '体脂率', unit: '%', min: 3, max: 60, step: 0.5, placeholder: '18' },
];

const GIRTH_FIELDS: FieldDef[] = [
  { key: 'waistCm', label: '腰围', unit: 'cm', min: 45, max: 160, step: 0.5, placeholder: '78' },
  { key: 'armCm', label: '臂围', unit: 'cm', min: 18, max: 60, step: 0.5, placeholder: '34' },
  { key: 'chestCm', label: '胸围', unit: 'cm', min: 60, max: 150, step: 0.5, placeholder: '96' },
  { key: 'hipCm', label: '臀围', unit: 'cm', min: 65, max: 160, step: 0.5, placeholder: '94' },
  { key: 'thighCm', label: '大腿围', unit: 'cm', min: 35, max: 90, step: 0.5, placeholder: '56' },
  { key: 'calfCm', label: '小腿围', unit: 'cm', min: 25, max: 60, step: 0.5, placeholder: '37' },
];

function readLocal(): BodyMeasurements {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function toNum(v: string): number | null {
  const trimmed = v.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export default function BodyMeasurementsCard({
  initial,
  onSave,
}: {
  initial?: BodyMeasurements;
  onSave?: (next: BodyMeasurements) => void;
}) {
  const [data, setData] = useState<BodyMeasurements>(() => ({ ...readLocal(), ...initial }));
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [savedHint, setSavedHint] = useState(false);

  useEffect(() => {
    setData((prev) => ({ ...prev, ...initial }));
  }, [initial?.heightCm, initial?.weightKg, initial?.bodyFatPct, initial?.waistCm, initial?.armCm, initial?.chestCm, initial?.hipCm, initial?.thighCm]);

  const startEdit = () => {
    const map: Record<string, string> = {};
    [...CORE_FIELDS, ...GIRTH_FIELDS].forEach((f) => {
      const val = data[f.key];
      map[f.key] = val != null ? String(val) : '';
    });
    setDraft(map);
    setEditing(true);
    setSavedHint(false);
  };

  const handleSave = () => {
    const next: BodyMeasurements = { ...data, updatedAt: new Date().toISOString().slice(0, 10) };
    [...CORE_FIELDS, ...GIRTH_FIELDS].forEach((f) => {
      const n = toNum(draft[f.key] ?? '');
      next[f.key] = n;
    });
    setData(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setHistory(saveHistoryPoint(next));
    } catch {
      /* ignore storage errors */
    }
    onSave?.(next);
    setEditing(false);
    setSavedHint(true);
    window.setTimeout(() => setSavedHint(false), 2000);
  };

  const bmi = useMemo(() => {
    const h = data.heightCm;
    const w = data.weightKg;
    if (!h || !w) return null;
    const m = h / 100;
    return (w / (m * m)).toFixed(1);
  }, [data.heightCm, data.weightKg]);

  const whr = useMemo(() => {
    const waist = data.waistCm;
    const hip = data.hipCm;
    if (!waist || !hip) return null;
    return (waist / hip).toFixed(2);
  }, [data.waistCm, data.hipCm]);

  return (
    <section className="bm-card" aria-label="身体数据与围度">
      <div className="bm-head">
        <div className="bm-title-wrap">
          <Ruler size={16} strokeWidth={2.2} aria-hidden="true" />
          <h3>身体围度与指标</h3>
        </div>
        {!editing ? (
          <button type="button" className="bm-edit-btn" onClick={startEdit}>
            <Pencil size={12} aria-hidden="true" />
            {savedHint ? '已保存' : '填写 / 修改'}
          </button>
        ) : (
          <div className="bm-actions">
            <button type="button" className="bm-cancel-btn" onClick={() => setEditing(false)}>取消</button>
            <button type="button" className="bm-save-btn" onClick={handleSave}>
              <Check size={13} strokeWidth={2.5} aria-hidden="true" />
              保存
            </button>
          </div>
        )}
      </div>

      {(bmi || whr) && !editing ? (
        <div className="bm-derived">
          {bmi ? <span>BMI <b>{bmi}</b></span> : null}
          {whr ? <span>腰臀比 <b>{whr}</b></span> : null}
          {data.updatedAt ? <span className="bm-date">更新于 {data.updatedAt}</span> : null}
        </div>
      ) : null}

      {editing ? (
        <div className="bm-form">
          <div className="bm-group-label">基础数据</div>
          <div className="bm-grid">
            {CORE_FIELDS.map((f) => (
              <label className="bm-field" key={f.key}>
                <span>{f.label}</span>
                <div className="bm-input-wrap">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={f.min}
                    max={f.max}
                    step={f.step}
                    placeholder={f.placeholder}
                    value={draft[f.key] ?? ''}
                    onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                  />
                  <em>{f.unit}</em>
                </div>
              </label>
            ))}
          </div>

          <div className="bm-group-label">围度记录（cm）</div>
          <div className="bm-grid">
            {GIRTH_FIELDS.map((f) => (
              <label className="bm-field" key={f.key}>
                <span>{f.label}</span>
                <div className="bm-input-wrap">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={f.min}
                    max={f.max}
                    step={f.step}
                    placeholder={f.placeholder}
                    value={draft[f.key] ?? ''}
                    onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                  />
                  <em>{f.unit}</em>
                </div>
              </label>
            ))}
          </div>
        </div>
      ) : (
        <div className="bm-grid is-view">
          {GIRTH_FIELDS.map((f) => {
            const val = data[f.key];
            return (
              <div className="bm-stat" key={f.key}>
                <span className="bm-stat-label">{f.label}</span>
                <div className="bm-stat-val">
                  <b>{val != null ? val : '--'}</b>
                  <em>{val != null ? f.unit : ''}</em>
                </div>
              </div>
            );
          })}
        </div>
      )}
          {(() => {
        const pts = history
          .map((e) => ({ date: e.date, v: Number(e.values?.waistCm) }))
          .filter((p) => Number.isFinite(p.v) && p.v > 0);
        if (pts.length < 2) {
          return (
            <div style={{ marginTop: 10, fontSize: 11, color: '#7a7264' }}>
              腰围趋势：再保存一次不同日期的记录，这里会自动画出真实变化折线
            </div>
          );
        }
        const vals = pts.map((p) => p.v);
        const min = Math.min(...vals);
        const max = Math.max(...vals);
        const span = Math.max(0.5, max - min);
        const W = 220;
        const H = 36;
        const d = pts.map((p, i) => {
          const x = (i / (pts.length - 1)) * (W - 8) + 4;
          const y = H - 5 - ((p.v - min) / span) * (H - 10);
          return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
        }).join(' ');
        const delta = +(pts[pts.length - 1].v - pts[0].v).toFixed(1);
        return (
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid #ece3d1' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#6b6254', marginBottom: 4 }}>
              <span>腰围趋势（最近 {pts.length} 次）</span>
              <b style={{ color: '#234739' }}>{delta > 0 ? `+${delta}` : delta} cm</b>
            </div>
            <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
              <path d={d} fill="none" stroke="#234739" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        );
      })()}
    </section>
  );
}
