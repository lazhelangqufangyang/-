import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronRight,
  Crown,
  Dumbbell,
  Flame,
  HeartPulse,
  LogIn,
  Pencil,
  Settings,
  Shield,
  Sunrise,
  Target,
  Trophy,
} from 'lucide-react';
import { logOut, readSession, sessionToken, setSessionToken } from '../api/account.js';
import PersonalRecord from '../components/PersonalRecord';
import LogoutConfirmDialog from '../components/profile/LogoutConfirmDialog';
import ProfileSettingsSheet from '../components/profile/ProfileSettingsSheet';
import BodyMeasurementsCard from '../components/profile/BodyMeasurementsCard';
import HorizontalAccordion from '../components/ui/HorizontalAccordion';
import { BADGES, computeBadges } from '../engine/badges.js';
import type { SettingsModule } from '../components/profile/profileTypes';

/** 训练、饮食、姿态检查共用的那一份档案（store 里的 state.profile） */
export type BodyProfile = {
  sex?: 'male' | 'female' | null;
  age?: number | null;
  heightCm?: number | null;
  weightKg?: number | null;
  bodyFatPct?: number | null;
  waistCm?: number | null;
  armCm?: number | null;
  chestCm?: number | null;
  hipCm?: number | null;
  thighCm?: number | null;
  calfCm?: number | null;
  goalKeys?: string[];
  goals?: Array<string | { kindKey?: string; key?: string }>;
  goalWish?: string;
  goal?: { kindKey?: string } | null;
};

type SetLog = {
  exId?: string;
  slotId?: string;
  weightKg?: number | null;
  reps?: number;
  date?: string;
  ts?: string;
};

type ProfilePageProps = {
  isLoggedIn?: boolean;
  onLogin?: () => void;
  onLogout?: () => void;
  onOpenModule?: (module: SettingsModule) => void;
  logs?: SetLog[];
  activityLogs?: { date?: string; minutes?: number; kind?: string; areas?: string[]; exIds?: string[] }[];
  sheets?: { date?: string; slots?: { id: string; setPlan?: unknown[] }[]; skipped?: string[] }[];
  bodyProfile?: BodyProfile;
};

const GOAL_LABELS: Record<string, string> = {
  shape: '穿衣有型',
  lean: '减脂',
  bulk: '增肌',
  strength: '力量',
  glute_legs: '臀腿',
  chest: '胸',
  shoulders: '肩',
  endurance: '体能',
  health: '健康',
};

/** 徽章的外观只放在这里，名称和解锁规则在 engine/badges.js */
const BADGE_VISUALS: Record<string, { icon: typeof Dumbbell; colors: [string, string]; ink: string }> = {
  first: { icon: Dumbbell, colors: ['#fff1f2', '#fecdd3'], ink: '#be123c' },
  iron: { icon: Shield, colors: ['#fff7d6', '#fde68a'], ink: '#a16207' },
  streak: { icon: Flame, colors: ['#fff1e6', '#fed7aa'], ink: '#c2410c' },
  pr: { icon: Trophy, colors: ['#fef9c3', '#fde047'], ink: '#a16207' },
  volume: { icon: Crown, colors: ['#ede9fe', '#c4b5fd'], ink: '#6d28d9' },
  cardio: { icon: HeartPulse, colors: ['#fce7f3', '#f9a8d4'], ink: '#be185d' },
  core: { icon: Target, colors: ['#dcfce7', '#86efac'], ink: '#15803d' },
  morning: { icon: Sunrise, colors: ['#e0f2fe', '#7dd3fc'], ink: '#0369a1' },
};

function formatMeasure(value: number | null | undefined) {
  if (value === null || value === undefined) return '--';
  const number = Number(value);
  if (!Number.isFinite(number)) return '--';
  return Number.isInteger(number) ? String(number) : number.toFixed(1);
}

type AccountSummary = { kind?: string; handle?: string; plan?: string };

export default function ProfilePage({
  isLoggedIn,
  onLogin,
  onLogout,
  onOpenModule,
  logs = [],
  activityLogs = [],
  sheets = [],
  bodyProfile,
}: ProfilePageProps) {
  const token = sessionToken();
  const loggedIn = Boolean(isLoggedIn) && Boolean(token);

  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [accountError, setAccountError] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);

  // 荣誉墙一行超出宽度时：鼠标可以拖着看，滚轮也能横向推，触屏仍用原生滑动
  const badgeScrollRef = useRef<HTMLDivElement | null>(null);
  const badgeDrag = useRef<{ x: number; left: number } | null>(null);

  const onLogoutRef = useRef(onLogout);
  useEffect(() => {
    onLogoutRef.current = onLogout;
  });

  const showToast = (text: string) => setToast({ id: Date.now(), text });

  useEffect(() => {
    const el = badgeScrollRef.current;
    if (!el) return undefined;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || el.scrollWidth <= el.clientWidth)
        return;
      event.preventDefault();
      el.scrollLeft += event.deltaY;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // 账号页负责登录/退出；这里只读一次会话，用来显示当前是哪种账号
  useEffect(() => {
    if (!loggedIn) {
      setAccount(null);
      setAccountError(false);
      return undefined;
    }
    let alive = true;
    setAccountError(false);
    readSession()
      .then((session) => {
        if (alive) setAccount(session as AccountSummary);
      })
      .catch(() => {
        if (alive) {
          setAccount(null);
          setAccountError(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [loggedIn, token]);

  const height = bodyProfile?.heightCm ?? null;
  const weight = bodyProfile?.weightKg ?? null;
  const goalLabels = useMemo(() => {
    const keys: string[] = [];
    if (Array.isArray(bodyProfile?.goalKeys)) keys.push(...bodyProfile.goalKeys);
    if (Array.isArray(bodyProfile?.goals)) {
      bodyProfile.goals.forEach((g) => {
        const k = typeof g === 'string' ? g : (g?.kindKey ?? g?.key ?? '');
        if (k) keys.push(k);
      });
    }
    if (bodyProfile?.goal?.kindKey) keys.push(bodyProfile.goal.kindKey);
    const labels = Array.from(new Set(keys))
      .map((k) => GOAL_LABELS[k] || '')
      .filter(Boolean);
    if (!labels.length && bodyProfile?.goalWish?.trim()) {
      labels.push(bodyProfile.goalWish.trim());
    }
    return labels;
  }, [bodyProfile?.goalKeys, bodyProfile?.goals, bodyProfile?.goal?.kindKey, bodyProfile?.goalWish]);
  const goalText = goalLabels.join(' · ');

  const missing = useMemo(() => {
    const out: string[] = [];
    if (bodyProfile?.sex == null) out.push('性别');
    if (bodyProfile?.age == null) out.push('年龄');
    if (height == null) out.push('身高');
    if (weight == null) out.push('体重');
    return out;
  }, [bodyProfile?.sex, bodyProfile?.age, height, weight]);

  const displayName = account?.kind === 'password' && account.handle ? account.handle : '训练者';
  const initial = displayName.trim().slice(0, 1) || '?';
  const statusHint = !loggedIn
    ? '登录后同步订阅，云端备份整份数据'
    : account
      ? account.kind === 'password'
        ? `账号密码登录 · ${account.handle ?? ''}`
        : `支付宝登录 · 尾号 ${account.handle ?? ''}`
      : accountError
        ? '账号服务暂时连不上，本机功能照常'
        : '正在读取账号…';

  // 徽章只读本机记录实时推导，回溯所有已有数据
  const badgesEarned = useMemo(
    () => computeBadges({ setLogs: logs, activityLogs, sheets }) as Record<string, boolean>,
    [logs, activityLogs, sheets],
  );
  const earnedCount = BADGES.filter((badge) => badgesEarned[badge.id]).length;

  const confirmLogout = () => {
    if (sessionToken()) void logOut().catch(() => {});
    setSessionToken(null);
    setLogoutOpen(false);
    showToast('已退出登录');
    onLogoutRef.current?.();
  };

  return (
    <>
      <style>{`.badge-scroll::-webkit-scrollbar{display:none}.badge-scroll{scrollbar-width:none}`}</style>
      <div
        className="profile-page min-h-screen bg-[#F7F2E8] pb-24 text-[#171512]"
      >
        <div className="screen-safe-top mx-auto max-w-3xl px-4">
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="mt-1.5 text-[26px] font-extrabold tracking-tight">我的</h1>
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="打开设置"
              aria-haspopup="dialog"
              aria-expanded={settingsOpen}
              className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#EAE2D4] bg-[#FFFDF8] text-[#6F675A] shadow-sm transition-all hover:text-[#171512] active:scale-95"
            >
              <Settings size={17} strokeWidth={1.9} />
            </button>
          </header>

          <div className="mt-5 grid min-w-0 gap-3">
            {/* 用户身份卡：游客态直接引导登录，登录态展示账号；退出登录收在卡片里 */}
            <section className="min-w-0 rounded-[20px] border border-[#EAE2D4] bg-[#FFFDF8] p-4 shadow-sm">
              {!loggedIn ? (
                <button
                  type="button"
                  onClick={onLogin}
                  className="profile-account-reset flex w-full appearance-none items-center gap-3.5 p-0 text-left active:scale-[0.99]"
                >
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#C9A24B] to-[#E6C476] text-[#17120A] ring-4 ring-[#C9A24B]/15">
                    <LogIn size={22} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-lg font-extrabold tracking-tight text-[#171512]">点击登录</h2>
                    <p className="mt-1 truncate text-xs text-[#6F675A]">账号密码或支付宝授权；订阅和云端备份都在账号里</p>
                  </div>
                  <ChevronRight size={18} className="shrink-0 text-[#CFC5B2]" />
                </button>
              ) : (
                <div className="flex items-center gap-3.5">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#C9A24B] to-[#E6C476] text-lg font-extrabold text-[#17120A] ring-4 ring-[#C9A24B]/15">
                    {initial}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-lg font-extrabold tracking-tight">{displayName}</h2>
                    <p className="mt-1 truncate text-xs text-[#6F675A]">{statusHint}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-600">
                      已登录
                    </span>
                    <button
                      type="button"
                      onClick={() => setLogoutOpen(true)}
                      className="appearance-none border-0 bg-transparent p-0 text-[11px] font-semibold text-[#8A6423] transition-colors hover:text-[#5F4318]"
                    >
                      退出登录
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* 三块内容改成横向标签，点哪个在下方展开哪个 */}
            <HorizontalAccordion
              ariaLabel="个人页分区"
              defaultValue="body"
              className="min-w-0"
              items={[
                {
                  key: 'body',
                  label: '身体档案',
                  content: (
                    <div className="pb-3">
                    <section className="min-w-0 rounded-[20px] border border-[#EAE2D4] bg-[#FFFDF8] p-5 shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h2 className="text-base font-extrabold tracking-tight">身体档案</h2>
                          <p className="mt-1 text-[11px] text-[#6F675A]">训练强度、热量参考、姿态检查都读这一份</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenModule?.('profile')}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E7DFD0] bg-[#FFFDF8] text-[#6F675A] transition-all hover:border-[#C9A24B]/50 hover:text-[#8A6423] active:scale-95"
                          aria-label="编辑身体档案"
                        >
                          <Pencil size={14} />
                        </button>
                      </div>

                      <div className="mt-4 grid grid-cols-3 gap-2">
                        <div className="min-w-0 rounded-xl border border-[#EFE6D6] bg-[#F8F3E9] p-3">
                          <div className="text-[10px] font-bold tracking-[0.08em] text-[#6F675A]">身高</div>
                          <div className="mt-1.5 flex items-baseline gap-1">
                            <b className="text-[22px] font-extrabold leading-none tracking-tight">{formatMeasure(height)}</b>
                            <span className="text-[10px] font-semibold text-[#6F675A]">cm</span>
                          </div>
                        </div>
                        <div className="min-w-0 rounded-xl border border-[#EFE6D6] bg-[#F8F3E9] p-3">
                          <div className="text-[10px] font-bold tracking-[0.08em] text-[#6F675A]">体重</div>
                          <div className="mt-1.5 flex items-baseline gap-1">
                            <b className="text-[22px] font-extrabold leading-none tracking-tight">{formatMeasure(weight)}</b>
                            <span className="text-[10px] font-semibold text-[#6F675A]">kg</span>
                          </div>
                        </div>
                        <div className="min-w-0 rounded-xl border border-[#EFE6D6] bg-[#F8F3E9] p-3">
                          <div className="text-[10px] font-bold tracking-[0.08em] text-[#6F675A]">目标</div>
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {goalLabels.length ? goalLabels.map((lbl) => (
                              <span key={lbl} className="rounded-md bg-[#EFE5CF] px-1.5 py-0.5 text-[11px] font-extrabold leading-tight text-[#5F4517]">{lbl}</span>
                            )) : <span className="text-base font-extrabold leading-none">--</span>}
                          </div>
                        </div>
                      </div>

                      {missing.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onOpenModule?.('profile')}
                          className="mt-3 flex w-full items-center gap-2 rounded-xl border border-[#E8D3A9] bg-[#F8EFDD] p-3 text-left"
                        >
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#EAD7AE] text-[11px] font-extrabold text-[#8A5F1C]">!</span>
                          <span className="min-w-0 flex-1 text-[11px] leading-relaxed text-[#8A5F1C]">
                            <b className="block font-bold">档案还缺：{missing.join('、')}</b>
                            <span className="mt-0.5 block text-[#9A6A1F]">补全后，饮食页才会按你的数据算热量与微量元素参考</span>
                          </span>
                          <span className="shrink-0 text-[11px] font-extrabold text-[#7A5A1E]">去补全 →</span>
                        </button>
                      )}
                    </section>

                    <BodyMeasurementsCard
                      initial={{
                        heightCm: bodyProfile?.heightCm ?? null,
                        weightKg: bodyProfile?.weightKg ?? null,
                        bodyFatPct: bodyProfile?.bodyFatPct ?? null,
                        waistCm: bodyProfile?.waistCm ?? null,
                        armCm: bodyProfile?.armCm ?? null,
                        chestCm: bodyProfile?.chestCm ?? null,
                        hipCm: bodyProfile?.hipCm ?? null,
                        thighCm: bodyProfile?.thighCm ?? null,
                        calfCm: bodyProfile?.calfCm ?? null,
                      }}
                    />
                    </div>
                  ),
                },
                {
                  key: 'pr',
                  label: '个人最好成绩',
                  content: (
                    <div className="pb-3">
                      <PersonalRecord className="w-full min-w-0" logs={logs} />
                    </div>
                  ),
                },
                {
                  key: 'badges',
                  label: '荣誉墙',
                  content: (
                    <div className="pb-3">
                    <section className="min-w-0 rounded-[20px] border border-[#EAE2D4] bg-[#FFFDF8] p-4 shadow-sm">
                      <div className="flex items-end justify-between">
                        <div>
                          <h2 className="text-base font-extrabold tracking-tight">荣誉墙</h2>
                          <p className="mt-1 text-[11px] text-[#6F675A]">已获得 {earnedCount} / {BADGES.length} 枚徽章</p>
                        </div>
                        <Trophy size={18} className="mb-1 text-[#CFC5B2]" />
                      </div>

                      <div
                        ref={badgeScrollRef}
                        className="badge-scroll mt-3 flex cursor-grab select-none gap-2.5 overflow-x-auto pb-1 active:cursor-grabbing"
                        role="group"
                        aria-label="徽章墙，可左右滑动查看"
                        onPointerDown={(event) => {
                          if (event.pointerType !== 'mouse' || event.button !== 0) return;
                          const el = badgeScrollRef.current;
                          if (!el) return;
                          badgeDrag.current = { x: event.clientX, left: el.scrollLeft };
                        }}
                        onPointerMove={(event) => {
                          const drag = badgeDrag.current;
                          const el = badgeScrollRef.current;
                          if (!drag || !el || event.pointerType !== 'mouse') return;
                          el.scrollLeft = drag.left - (event.clientX - drag.x);
                        }}
                        onPointerUp={() => { badgeDrag.current = null; }}
                        onPointerLeave={() => { badgeDrag.current = null; }}
                        onPointerCancel={() => { badgeDrag.current = null; }}
                      >
                        {BADGES.map((badge) => {
                          const visual = BADGE_VISUALS[badge.id];
                          const Icon = visual?.icon ?? Trophy;
                          const earned = Boolean(badgesEarned[badge.id]);
                          return (
                            <div
                              key={badge.id}
                              className={`w-[100px] shrink-0 snap-start rounded-xl border p-3 text-center ${
                                earned
                                  ? 'border-[#E4D3AE] bg-[#FDF7EA]'
                                  : 'border-[#EFE6D6] bg-[#F8F3E9] opacity-60'
                              }`}
                            >
                              <div
                                className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
                                  earned ? '' : 'bg-[#F1EADD] text-[#B3A894]'
                                }`}
                                style={earned && visual
                                  ? { background: `linear-gradient(135deg, ${visual.colors[0]}, ${visual.colors[1]})`, color: visual.ink }
                                  : undefined}
                              >
                                <Icon size={25} strokeWidth={1.8} />
                              </div>
                              <div className="mt-2 truncate text-[11px] font-extrabold text-[#171512]">{badge.name}</div>
                              <div className="mt-1 truncate text-[11px] text-[#6F675A]">{badge.desc}</div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                    </div>
                  ),
                },
              ]}
            />
          </div>
        </div>
      </div>

      <ProfileSettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        loggedIn={loggedIn}
        onOpenModule={onOpenModule}
      />

      <LogoutConfirmDialog
        open={logoutOpen}
        onCancel={() => setLogoutOpen(false)}
        onConfirm={confirmLogout}
      />

      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18 }}
            className="profile-logout-dock pointer-events-none fixed inset-x-0 z-[95] flex justify-center px-6"
          >
            <div
              role="status"
              aria-live="polite"
              className="rounded-full bg-[#0B1210]/95 px-4 py-2.5 text-xs font-medium text-white shadow-lg"
            >
              {toast.text}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
