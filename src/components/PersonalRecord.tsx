import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronRight, Trophy } from 'lucide-react';
import { partBests } from '../engine/logbook.js';
import BottomSheet from './profile/BottomSheet';

export type PRKey = 'chest' | 'back' | 'shoulders' | 'arms' | 'legs';

const PR_PARTS: Record<PRKey, { label: string }> = {
  chest: { label: '胸部' },
  back: { label: '背部' },
  shoulders: { label: '肩部' },
  arms: { label: '手臂' },
  legs: { label: '腿部' },
};

const PR_KEYS = Object.keys(PR_PARTS) as PRKey[];
const GOLD = '#D8B36A';
const VISIBLE_ROWS = 3;

type LogRow = {
  exId: string;
  name: string;
  unit: string;
  weight: number | null;
  reps: number;
  date: string;
  maxReps: number;
  maxRepsDate: string;
  sets: number;
};

function fmtDate(iso: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.slice(5) : '';
}

function fmtUnit(unit: string) {
  return unit === '每手kg' ? 'kg/手' : unit === 'kg' ? 'kg' : '';
}

/** 有重量写「30 kg/手 × 12」，自重只写「自重 × 15」 */
function fmtBest(row: LogRow) {
  if (row.weight === null)
    return `自重 × ${row.maxReps}`;
  return `${row.weight} ${fmtUnit(row.unit)} × ${row.reps}`;
}

export default function PersonalRecord({
  className = '',
  logs = [],
}: {
  className?: string;
  logs?: { exId?: string; weightKg?: number | null; reps?: number; date?: string; slotId?: string }[];
}) {
  const [activeKey, setActiveKey] = useState<PRKey>('chest');
  const [sheetOpen, setSheetOpen] = useState(false);

  // 榜单完全由本机记录算出：每个动作一行，取正式组里最重的一组和单组最高次数
  const bests = useMemo(() => partBests(logs) as Record<PRKey, LogRow[]>, [logs]);
  const rows = bests[activeKey];
  const part = PR_PARTS[activeKey];
  const hasAny = PR_KEYS.some((key) => bests[key].length > 0);
  const top = rows[0] ?? null;
  const rest = rows.slice(1, VISIBLE_ROWS);
  const topDate = top ? fmtDate(top.weight === null ? top.maxRepsDate : top.date) : '';

  const selectPart = (key: PRKey) => {
    if (key === activeKey)
      return;
    setActiveKey(key);
    setSheetOpen(false);
  };

  return (<section
      className={`relative select-none overflow-hidden rounded-[20px] border border-[#EAE2D4] bg-[#FFFDF8] text-[#171512] shadow-sm ${className}`}
      aria-label="个人最好成绩"
    >
      <div className="relative p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#8A6423]">
              PERSONAL RECORD
            </span>
            <h2 className="mt-1 text-lg font-extrabold tracking-tight">个人最好成绩</h2>
          </div>
          <span className="shrink-0 rounded-full border border-[#EAE2D4] bg-[#F8F3E9] px-2.5 py-1 text-[10px] font-bold text-[#6F675A]">
            {hasAny ? '本地记录' : '还没有记录'}
          </span>
        </div>

        <div className="no-scrollbar mt-4 flex gap-5 overflow-x-auto" role="tablist" aria-label="选择训练部位">
          {PR_KEYS.map((key) => {
            const selected = activeKey === key;
            return (<button
              key={key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => selectPart(key)}
              className={`relative shrink-0 appearance-none border-0 bg-transparent px-0 pb-2 pt-0 text-xs font-bold transition-colors ${
                selected ? 'text-[#171512]' : 'text-[#9A9184] hover:text-[#6F675A]'
              }`}
            >
              {PR_PARTS[key].label}
              {selected && (<motion.span
                  layoutId="personal-record-tab"
                  className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#B8893B]"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                />)}
            </button>);
          })}
        </div>

        <p className="mt-2 text-[10px] font-medium leading-relaxed text-[#8A8172]">
          按主动肌归到五个部位，只算正式组；自重动作只看次数
        </p>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeKey}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: [0.22, 0.61, 0.36, 1] }}
            className="mt-4"
            aria-live="polite"
          >
            {!top ? (<>
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#9A9184]">
                  <Trophy size={11} className="text-[#B8893B]"/>
                  还没有记录
                </div>
                <p className="mt-2 text-sm font-bold text-[#171512]">{part.label}还没有记录</p>
                <p className="mt-1 text-[11px] font-medium leading-relaxed text-[#6F675A]">
                  练完一次训练，这个部位的每个动作都会留下最好成绩
                </p>
              </>) : (<>
                <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8A8172]">
                  {part.label} · 最重一次
                </div>
                <p className="mt-1 truncate text-sm font-bold text-[#171512]">{top.name}</p>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-[42px] font-extrabold leading-none tracking-[-0.04em] text-[#B8893B]">
                    {top.weight === null ? top.maxReps : top.weight}
                  </span>
                  <span className="text-xs font-bold text-[#8A8172]">
                    {top.weight === null ? '次' : fmtUnit(top.unit)}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-3 text-[10px] text-[#6F675A]">
                  <span>
                    {top.weight === null ? '自重动作' : `× ${top.reps} 次`} · 单组最高 {top.maxReps} 次
                  </span>
                  {topDate && <span className="num shrink-0">突破于 {topDate}</span>}
                </div>

                {rest.length > 0 && (<div className="mt-3 border-t border-[#F0EAE0]">
                    {rest.map((row) => (<div
                        key={row.exId}
                        className="flex items-center gap-3 border-b border-[#F4EEE4] py-2.5 last:border-0"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11px] font-bold text-[#171512]">{row.name}</p>
                          <p className="mt-0.5 text-[10px] text-[#8A8172]">
                            单组最高 {row.maxReps} 次
                            {fmtDate(row.date) ? ` · ${fmtDate(row.date)}` : ''}
                          </p>
                        </div>
                        <p className="shrink-0 text-xs font-extrabold text-[#8A6423]">{fmtBest(row)}</p>
                      </div>))}
                  </div>)}

                {rows.length > VISIBLE_ROWS && (<button
                    type="button"
                    onClick={() => setSheetOpen(true)}
                    className="mt-2 flex w-full appearance-none items-center justify-center gap-1 rounded-lg border-0 bg-transparent py-1.5 text-[11px] font-bold text-[#8A8172] transition-colors hover:text-[#8A6423]"
                  >
                    查看全部 {rows.length} 个动作
                    <ChevronRight size={12}/>
                  </button>)}
              </>)}
          </motion.div>
        </AnimatePresence>
      </div>

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={`${part.label} · 全部动作`}
        subtitle={`共 ${rows.length} 个动作，按正式组最好成绩排序`}
      >
        <div className="mt-4 divide-y divide-[#F0EAE0]">
          {rows.map((row, index) => (<div key={row.exId} className="flex items-center gap-3 py-3">
              <span className="w-6 shrink-0 text-center text-xs font-extrabold text-[#B8893B]">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-[#171512]">{row.name}</p>
                <p className="mt-0.5 text-[11px] text-[#6F675A]">
                  单组最高 {row.maxReps} 次
                  {fmtDate(row.maxRepsDate || row.date) ? ` · ${fmtDate(row.maxRepsDate || row.date)}` : ''}
                </p>
              </div>
              <p className="shrink-0 text-sm font-extrabold text-[#B8893B]">{fmtBest(row)}</p>
            </div>))}
        </div>
      </BottomSheet>
    </section>);
}
