import { useRef, useState } from 'react';
import type { Swiper as SwiperType } from 'swiper';
import { Swiper, SwiperSlide } from 'swiper/react';
import { EffectCoverflow } from 'swiper/modules';
import { Check, Dumbbell, Heart, Plus, Search, X } from 'lucide-react';
import { BROWSE_AREAS, EXERCISES, byId, exercisePlace } from '../engine/exercises.js';
import { SPORTS } from '../engine/sports.js';
import { exerciseImage } from '../engine/exercise-images.js';
import { Pager } from '../components/ui.jsx';
import 'swiper/css';
import 'swiper/css/effect-coverflow';

type RawExercise = {
  id: string;
  name: string;
  muscles?: string[];
  equipment?: string[];
  aliases?: string[];
};

type Exercise = {
  id: string;
  name: string;
  muscle: string;
  equipment: string;
  place?: string;
  /** 常见别名（旧叫法 / 搜得到的同义名），只参与搜索，不在列表里另占一行 */
  alias?: string;
};

const PLACE_LABEL: Record<string, string> = { gym: '健身房', home: '居家', cardio: '有氧' };

type TrainingPart = {
  id: string;
  title: string;
  shortName: string;
  image: string;
  muscles: string;
  /** 「运动」这一档：整项运动，只记时长，不走动作库那套挑动作 */
  sport?: boolean;
  actions: Exercise[];
};

type BrowseArea = {
  key: string;
  title: string;
  test: (exercise: RawExercise) => boolean;
};

const AREA_MAP = new Map(
  (BROWSE_AREAS as BrowseArea[]).map((area) => [area.key, area]),
);

const PAGE_SIZE = 8;

const toAction = (exercise: RawExercise): Exercise => {
  const muscles = Array.isArray(exercise.muscles) ? exercise.muscles : [];
  const equipment = Array.isArray(exercise.equipment) ? exercise.equipment : [];

  return {
    id: String(exercise.id),
    name: exercise.name,
    muscle: muscles.slice(0, 2).join(' · ') || '全身',
    equipment: equipment.join(' / ') || '自重',
    place: exercisePlace(exercise),
    image: exerciseImage(String(exercise.id)),
    alias: Array.isArray(exercise.aliases) ? exercise.aliases.join(' ') : '',
  };
};

const actionsFor = (keys: string[] = [], all = false): Exercise[] => {
  const source = all
    ? (EXERCISES as RawExercise[])
    : (EXERCISES as RawExercise[]).filter((exercise) =>
        keys.some((key) => AREA_MAP.get(key)?.test(exercise)),
      );

  return source.map(toAction);
};

const PART_DEFS: Array<{
  id: string;
  title: string;
  shortName: string;
  image: string;
  muscles: string;
  keys?: string[];
  all?: boolean;
  sport?: boolean;
}> = [
  {
    id: 'chest',
    title: '胸部训练',
    shortName: '胸部',
    image:
      'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?auto=format&fit=crop&w=900&q=80',
    muscles: '胸大肌 · 三角肌前束',
    keys: ['chest'],
  },
  {
    id: 'back',
    title: '背部训练',
    shortName: '背部',
    image:
      'https://images.unsplash.com/photo-1603287681836-b174ce5074c2?auto=format&fit=crop&w=900&q=80',
    muscles: '背阔肌 · 斜方肌',
    keys: ['back'],
  },
  {
    id: 'shoulder',
    title: '肩部训练',
    shortName: '肩部',
    image:
      'https://images.unsplash.com/photo-1532029837206-abbe2b7620e3?auto=format&fit=crop&w=900&q=80',
    muscles: '三角肌前中后束',
    keys: ['shoulder'],
  },
  {
    id: 'arms',
    title: '手臂训练',
    shortName: '手臂',
    image:
      'https://images.unsplash.com/photo-1583454110551-21f2fa2afe61?auto=format&fit=crop&w=900&q=80',
    muscles: '肱二头肌 · 肱三头肌',
    keys: ['arm'],
  },
  {
    id: 'legs',
    title: '腿部训练',
    shortName: '腿部',
    image:
      'https://images.unsplash.com/photo-1434682881908-b43d0467b798?auto=format&fit=crop&w=900&q=80',
    muscles: '股四头肌 · 腘绳肌 · 臀',
    keys: ['leg', 'glute'],
  },
  {
    id: 'abs',
    title: '腹部训练',
    shortName: '腹部',
    image:
      'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=900&q=80',
    muscles: '腹直肌 · 腹斜肌',
    keys: ['core'],
  },
  {
    id: 'cardio',
    title: '有氧训练',
    shortName: '有氧',
    image:
      'https://images.unsplash.com/photo-1538805060514-97d9cc17730c?auto=format&fit=crop&w=900&q=80',
    muscles: '心肺耐力 · 全身',
    keys: ['cardio'],
  },
  {
    id: 'sport',
    title: '运动项目',
    shortName: '运动',
    image:
      'https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80',
    muscles: '篮球 · 足球 · 网球 · 游泳',
    sport: true,
  },
];

const PARTS: TrainingPart[] = PART_DEFS.map((part) => ({
  id: part.id,
  title: part.title,
  shortName: part.shortName,
  image: part.image,
  muscles: part.muscles,
  sport: part.sport,
  // 整项运动不是动作：名字、场地直接摊出来，点一下去记录页记时长
  actions: part.sport
    ? SPORTS.map((sport) => ({
        id: sport.id,
        name: sport.name,
        muscle: sport.tag,
        equipment: sport.site,
      }))
    : actionsFor(part.keys, part.all),
}));

export default function MovesPage({
  picked = [],
  onTogglePick,
  favorites = [],
  onToggleFavorite,
  recPicked = null,
  recDate = '',
  onToggleRecPick,
  onFinishRecPick,
  dayPicked = null,
  dayDate = '',
  onToggleDayPick,
  onFinishDayPick,
  planPicked = null,
  onTogglePlanPick,
  onFinishPlanPick,
  onPickSport,
}: {
  picked?: string[];
  onTogglePick?: (exerciseId: string) => void;
  favorites?: string[];
  onToggleFavorite?: (exerciseId: string) => void;
  recPicked?: string[] | null;
  recDate?: string;
  onToggleRecPick?: (exerciseId: string) => void;
  onFinishRecPick?: () => void;
  dayPicked?: string[] | null;
  dayDate?: string;
  onToggleDayPick?: (exerciseId: string) => void;
  onFinishDayPick?: () => void;
  planPicked?: string[] | null;
  onTogglePlanPick?: (exerciseId: string) => void;
  onFinishPlanPick?: () => void;
  onPickSport?: (sportName: string) => void;
}) {
  const swiperRef = useRef<SwiperType | null>(null);
  const listRef = useRef<HTMLElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [quickFilter, setQuickFilter] = useState<'all' | 'bodyweight' | 'dumbbell' | 'gym' | 'lean'>('all');

  const keyword = query.trim().toLowerCase();
  const recMode = recPicked !== null;
  const dayMode = dayPicked !== null;
  const planMode = planPicked !== null;
  // 篮球、网球、游泳这些整项运动也留在动作库里：哪怕是从「给某天加动作」进来，
  // 也能直接翻到「运动项目」；点一项会跳到记录页按分钟记时长，不会被当成同一个动作塞进计划。
  const listParts = PARTS;
  const activePart = listParts[Math.min(activeIndex, listParts.length - 1)] ?? listParts[0];
  const isSportPart = Boolean(activePart.sport);
  const activeIds = dayMode ? dayPicked : recMode ? recPicked : planMode ? planPicked : picked;
  const toggleActive = dayMode ? onToggleDayPick : recMode ? onToggleRecPick : planMode ? onTogglePlanPick : onTogglePick;
  const todayLabel = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });
  const recLabel = recDate
    ? new Date(`${recDate}T00:00:00`).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })
    : '';
  const dayLabel = dayDate
    ? new Date(`${dayDate}T00:00:00`).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })
    : '';
  // 有搜索词时把「全部动作」和「运动项目」一起搜：这样输入篮球、网球或某个别名，
  // 不管当前停在哪一格里都能找到，不用先猜它在哪个分类。
  const searchPool = keyword
    ? [...new Map(listParts.flatMap((part) => part.actions).map((action) => [action.id, action])).values()]
    : activePart.actions;
  const filteredActions = searchPool.filter(
    (action) =>
      !keyword ||
      action.name.toLowerCase().includes(keyword) ||
      (action.alias ?? '').toLowerCase().includes(keyword) ||
      action.muscle.toLowerCase().includes(keyword) ||
      action.equipment.toLowerCase().includes(keyword),
  );
  const pageCount = Math.max(1, Math.ceil(filteredActions.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibleActions = filteredActions.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );
  const goPage = (next: number) => {
    setPage(next);
    listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // 「全部动作」展示所有收藏；翻到具体部位时只看这个部位的收藏，翻到别的部位不会串台
  const favoriteActions = activePart.sport
    ? []
    : activePart.actions.filter((action) => favorites.includes(action.id));
  const selectedCount = activeIds?.length ?? 0;

  return (
    <>
      <style>{`
        .exercise-swiper {
          overflow: visible;
          padding: 12px 0 20px;
        }
        .exercise-swiper .swiper-slide {
          height: auto;
          opacity: .5;
          transition: opacity .35s ease;
        }
        .exercise-swiper .swiper-slide-active {
          opacity: 1;
        }
        .exercise-swiper .part-card {
          transform: scale(.86);
          transition: transform .45s cubic-bezier(.22,.61,.36,1), box-shadow .45s ease;
        }
        .exercise-swiper .swiper-slide-active .part-card {
          transform: scale(1);
          box-shadow: 0 24px 50px rgba(184, 137, 59, .22);
        }
        .exercise-swiper .swiper-slide-shadow-left,
        .exercise-swiper .swiper-slide-shadow-right {
          border-radius: 1rem;
        }
      `}</style>

      <main className="min-h-screen bg-[#16130e] pb-28 text-[#171512]">
        <div className="screen-safe-top mx-auto max-w-md px-4 md:max-w-2xl">
          <header>
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-[#b8893b]">
              <Dumbbell size={14} />
              EXERCISE LIBRARY
            </div>
            <h1 className="mt-2 text-[28px] font-extrabold tracking-tight">
              {dayMode ? '调整动作' : recMode ? '挑动作' : planMode ? '选动作' : '动作库'}
            </h1>
            <p className="mt-1 text-xs font-medium text-[#6b6254]">
              {dayMode
                ? `给 ${dayLabel}调整动作：加进来或移出去，改完点「保存调整」`
                : recMode
                  ? `给 ${recLabel} 的记录挑动作`
                  : planMode
                    ? '给「训练方式」挑动作，以后每周都用这一套'
                    : `${todayLabel} · 点一下加入今天`}
            </p>

            {(dayMode || recMode || planMode) && (!isSportPart || keyword) && (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[#3a3226] bg-[#0B1210] px-4 py-3 text-white">
                <span className="text-xs font-bold">
                  已选 <b className="text-base font-extrabold text-[#E6C476]">{selectedCount}</b> 个动作
                </span>
                <button
                  type="button"
                  onClick={dayMode ? onFinishDayPick : recMode ? onFinishRecPick : onFinishPlanPick}
                  className="rounded-full bg-[#C9A24B] px-4 py-1.5 text-[11px] font-bold text-[#17120A] active:scale-95"
                >
                  {dayMode ? '保存调整' : '选好了'}
                </button>
              </div>
            )}

            {dayMode && (
              <div className="mt-3 rounded-2xl border border-[#3a3226] bg-[#241f18] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#6b6254]">
                    这天的动作
                  </span>
                  <span className="text-[11px] font-bold text-[#b8893b]">
                    {(dayPicked ?? []).length} 个
                  </span>
                </div>
                {(dayPicked ?? []).length ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(dayPicked ?? []).map((id) => {
                      const action = byId(id);
                      if (!action) return null;
                      return (
                        <button
                          key={`day-${id}`}
                          type="button"
                          onClick={() => onToggleDayPick?.(id)}
                          aria-label={`从这天移出 ${action.name}`}
                          className="flex items-center gap-1.5 rounded-full border border-[#D8B26E] bg-[#3a2d18] px-3 py-1.5 text-[12px] font-bold text-[#171512] active:scale-95"
                        >
                          {action.name}
                          <X size={12} strokeWidth={2.5} className="text-[#b8893b]" />
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-2 text-[11px] font-medium text-[#6b6254]">
                    这一天还没有动作，从下面挑一个加进来。
                  </p>
                )}
                <p className="mt-2 text-[11px] font-medium text-[#6b6254]">
                  点动作后面的 × 从这天移出；下面标「已选」的再点一下也会移出。
                </p>
              </div>
            )}

            <div className="mt-5 flex h-12 items-center gap-2 rounded-xl border border-[#e6dcc7] bg-[#f7f2e8] px-4">
              <Search size={17} className="shrink-0 text-[#6b6254]" />
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="搜索动作、目标肌群或器械"
                className="search-input-reset w-full appearance-none p-0 text-sm text-[#171512] ring-0 placeholder:text-[#6b6254] focus:ring-0"
              />
              {query && (
                <button type="button" onClick={() => { setQuery(''); setPage(1); }} className="shrink-0 text-[#6b6254] active:scale-90" aria-label="清除搜索">
                  <X size={15} />
                </button>
              )}
            </div>
          </header>

          {/* 3D 部位轮播 */}
          <div className="relative -mx-4 mt-5 overflow-hidden">
            <div className="pointer-events-none absolute left-1/2 top-8 h-36 w-72 -translate-x-1/2 rounded-full bg-[#C9A24B]/15 blur-3xl" />
            <Swiper
              modules={[EffectCoverflow]}
              effect="coverflow"
              grabCursor
              centeredSlides
              slidesPerView="auto"
              spaceBetween={8}
              speed={650}
              resistanceRatio={0.65}
              watchSlidesProgress
              slideToClickedSlide
              coverflowEffect={{
                rotate: 22,
                stretch: 0,
                depth: 130,
                modifier: 1.15,
                slideShadows: false,
              }}
              onSwiper={(swiper) => {
                swiperRef.current = swiper;
              }}
              onSlideChange={(swiper) => {
                setActiveIndex(swiper.activeIndex);
                setQuery('');
                setPage(1);
              }}
              className="exercise-swiper"
            >
              {listParts.map((part, index) => {
                const active = index === activeIndex;
                return (
                  <SwiperSlide key={part.id} className="!w-[280px] sm:!w-[300px]">
                    <button
                      type="button"
                      onClick={() => swiperRef.current?.slideTo(index)}
                      className={`part-card relative block aspect-[16/9] w-full overflow-hidden rounded-2xl border border-white/10 bg-[#0B1210] text-left shadow-2xl ${
                        active ? 'ring-1 ring-white/20' : ''
                      }`}
                      aria-label={`查看${part.title}`}
                    >
                      <img
                        src={part.image}
                        alt={part.title}
                        loading="lazy"
                        className="absolute inset-0 h-full w-full object-cover"
                        onError={(event) => {
                          event.currentTarget.style.display = 'none';
                        }}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />

                      <span className="absolute right-3 top-3 rounded-full bg-black/40 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur">
                        {part.actions.length} {part.sport ? '项运动' : '个动作'}
                      </span>

                      <span
                        className={`absolute left-4 top-3 h-1 w-8 rounded-full transition-colors ${
                          active ? 'bg-[#C9A24B]' : 'bg-white/30'
                        }`}
                      />

                      <span className="absolute inset-x-0 bottom-0 block p-4">
                        <span className="block text-[11px] font-bold uppercase tracking-[0.2em] text-white/60">
                          {part.sport ? 'SPORT' : 'TARGET AREA'}
                        </span>
                        <span className="mt-0.5 block text-[22px] font-extrabold tracking-tight text-white">
                          {part.title}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] font-medium text-white/60">
                          {part.muscles}
                        </span>
                      </span>
                    </button>
                  </SwiperSlide>
                );
              })}
            </Swiper>
            <p className="mt-1 text-center text-[11px] font-medium text-[#6b6254]">左右滑动切换分类</p>
          </div>

          {/* 我的喜欢：每个收藏单独一张大卡片，不再挤成一排小胶囊 */}
          {favoriteActions.length > 0 && (
            <section
              className="mt-6 rounded-[24px] border border-[#6d5523] bg-gradient-to-br from-[#2c2417] via-[#241f18] to-[#1d1913] p-4 shadow-[0_24px_48px_-32px_rgba(201,162,75,0.55)] md:p-5"
              aria-labelledby="favorites-title"
            >
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#e6c476] text-[#17120a] shadow-[0_8px_18px_-10px_rgba(230,196,118,0.65)]">
                  <Heart size={20} strokeWidth={2.3} fill="currentColor" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#b8893b]">FAVORITES</div>
                  <h2 id="favorites-title" className="mt-0.5 text-[22px] font-black leading-tight tracking-tight text-[#fff4d6]">
                    我的喜欢
                  </h2>
                </div>
                <span className="shrink-0 rounded-full border border-[#6d5523] bg-[#16130e] px-3 py-1.5 text-[11px] font-extrabold text-[#f0d59a]">
                  {favoriteActions.length} 个动作
                </span>
              </div>

              <p className="mt-2.5 text-[11px] font-medium leading-relaxed text-[#c9bda4]">
                {`只显示「${activePart.shortName}」里收藏的动作`}
              </p>

              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {favoriteActions.map((action) => {
                  const on = activeIds?.includes(action.id) ?? false;
                  const statusLabel = on
                    ? dayMode
                      ? '移出'
                      : recMode || planMode
                        ? '已选'
                        : '已加入'
                    : dayMode
                      ? '加进'
                      : recMode
                        ? '选它'
                        : planMode
                          ? '选上'
                          : '加进今天';
                  return (
                    <button
                      key={`fav-${action.id}`}
                      type="button"
                      onClick={() => toggleActive?.(action.id)}
                      aria-pressed={on}
                      className={`flex min-h-[92px] w-full items-center gap-3 rounded-2xl border px-3.5 py-3.5 text-left transition-all active:scale-[0.985] ${
                        on
                          ? 'border-[#e6c476] bg-[#3a2d18] shadow-[0_16px_30px_-20px_rgba(230,196,118,0.5)]'
                          : 'border-[#554836] bg-[#2a2319] shadow-[0_12px_26px_-22px_rgba(0,0,0,0.9)] hover:border-[#c9a24b] hover:bg-[#2f271b]'
                      }`}
                    >
                      <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[14px] border border-[#6d5523] bg-[#1d1913]">
                        {action.image ? (
                          <img src={action.image} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" onError={(event) => { (event.currentTarget.parentElement as HTMLElement).dataset.fallback = '1'; (event.currentTarget as HTMLImageElement).style.display = 'none'; }} />
                        ) : null}
                        <Heart size={19} strokeWidth={2.4} fill="currentColor" className={`absolute inset-0 m-auto ${on ? 'text-[#b8893b]' : 'text-[#b8893b]'}`} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[16px] font-extrabold leading-snug text-[#fff4d6]">
                          {action.name}
                        </span>
                        <span className="mt-1 block text-[11px] font-medium leading-snug text-[#c9bda4]">
                          {action.muscle} · {PLACE_LABEL[action.place ?? ''] ?? action.equipment}
                        </span>
                      </span>
                      <span
                        className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-extrabold ${
                          on ? 'bg-[#e6c476] text-[#17120a]' : 'bg-[#3a3226] text-[#f0d59a]'
                        }`}
                      >
                        {on ? (
                          dayMode ? <X size={12} strokeWidth={3} /> : <Check size={12} strokeWidth={3} />
                        ) : (
                          <Plus size={12} strokeWidth={3} />
                        )}
                        {statusLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              <p className="mt-3 text-[11px] font-medium leading-relaxed text-[#6b6254]">
                {dayMode
                  ? '点卡片加入或移出这一天，改完点上面的「保存调整」'
                  : recMode
                    ? '点卡片选上，选完点上面的「选好了」'
                    : planMode
                      ? '点卡片选上，选完点上面的「选好了」'
                      : '点卡片就能加进今天的动作表'}
              </p>
            </section>
          )}

          {/* 联动动作列表 */}
          <section className="mt-5 scroll-mt-4" ref={listRef}>
            <div className="flex items-end justify-between">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#6b6254]">
                  {keyword ? 'SEARCH' : isSportPart ? 'SPORTS' : 'ACTIONS'}
                </div>
                <h2 className="mt-1 text-lg font-extrabold tracking-tight">
                  {keyword ? '搜索结果' : activePart.title} · {filteredActions.length} {keyword ? '个结果' : isSportPart ? '项运动' : '个动作'}
                </h2>
              </div>
              <span className="rounded-full border border-[#e6dcc7] bg-[#f7f2e8] px-2.5 py-1 text-[11px] font-bold text-[#7a5a1e]">
                {keyword ? '全库' : activePart.shortName}
              </span>
            </div>

                        {/* 第三种：筛选胶囊条 + 精选横滑卡片 */}
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1 no-scrollbar" role="tablist" aria-label="动作筛选">
              {([
                ['all', '全部'],
                ['bodyweight', '自重'],
                ['dumbbell', '哑铃 / 小器械'],
                ['gym', '健身房'],
                ['lean', '适合减脂'],
              ] as const).map(([key, label]) => {
                const active = quickFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => { setQuickFilter(key); setPage(1); }}
                    className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all ${
                      active
                        ? 'border-[#234739] bg-[#234739] text-[#fffdf8] shadow-sm'
                        : 'border-[#e6dcc7] bg-[#fffdf8] text-[#5c5346]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {filteredActions.length > 0 && currentPage === 1 && !keyword && (
              <div className="mt-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-[#7a5a1e]">
                  <span>精选推荐 · 横向滑动</span>
                  <span>{Math.min(6, filteredActions.length)} 个</span>
                </div>
                <div className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-2 no-scrollbar">
                  {filteredActions.slice(0, 6).map((action) => {
                    const on = activeIds?.includes(action.id) ?? false;
                    return (
                      <button
                        key={`feat-${action.id}`}
                        type="button"
                        onClick={() => (isSportPart ? onPickSport?.(action.name) : toggleActive?.(action.id))}
                        className={`w-[154px] shrink-0 snap-start rounded-2xl border p-3 text-left transition-all active:scale-[0.98] ${
                          on
                            ? 'border-[#234739] bg-[#eef5f1]'
                            : 'border-[#e6dcc7] bg-white/90 shadow-sm backdrop-blur'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="rounded-full bg-[#f7f2e8] px-2 py-0.5 text-[10px] font-bold text-[#7a5a1e]">
                            {PLACE_LABEL[action.place ?? ''] ?? action.equipment ?? '通用'}
                          </span>
                          <span className={`flex h-5 w-5 items-center justify-center rounded-full ${on ? 'bg-[#234739] text-white' : 'bg-[#f2ece0] text-[#234739]'}`}>
                            {on ? <Check size={11} strokeWidth={3} /> : <Plus size={11} strokeWidth={3} />}
                          </span>
                        </div>
                        <div className="mt-2.5 line-clamp-1 text-[13px] font-extrabold text-[#171512]">{action.name}</div>
                        <div className="mt-0.5 line-clamp-1 text-[11px] text-[#6b6254]">{action.muscle}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-3 grid gap-2 md:grid-cols-2">
              {visibleActions.map((action) => {
                const on = activeIds?.includes(action.id) ?? false;
                const fav = favorites.includes(action.id);
                return (
                  <div
                    key={action.id}
                    className={`flex w-full items-center gap-2 rounded-2xl border pl-4 pr-2 shadow-sm transition-all ${
                      on
                        ? 'border-[#234739] bg-[#eef5f1]'
                        : 'border-[#e6dcc7] bg-[#fffdf8] hover:border-[#c9a24b] hover:shadow-md'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => (isSportPart ? onPickSport?.(action.name) : toggleActive?.(action.id))}
                      aria-pressed={isSportPart ? undefined : on}
                      className="flex min-w-0 flex-1 items-center gap-3 py-3.5 text-left active:scale-[0.99]"
                    >
                      <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-[#e6dcc7] bg-[#f7f2e8]">
                        {action.image ? (
                          <img src={action.image} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" onError={(event) => { (event.currentTarget as HTMLImageElement).style.display = 'none'; }} />
                        ) : (
                          <Dumbbell size={16} className="absolute inset-0 m-auto text-[#8a7c67]" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-[#171512]">{action.name}</span>
                        <span className="mt-0.5 block truncate text-[11px] font-medium text-[#6b6254]">
                          {action.muscle} · {PLACE_LABEL[action.place ?? ''] ?? action.equipment}
                        </span>
                      </span>
                      <span
                        className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold ${
                          on ? 'bg-[#234739] text-[#fffdf8]' : 'bg-[#f2ece0] text-[#234739]'
                        }`}
                      >
                        {!isSportPart && on ? (
                          dayMode ? <X size={12} strokeWidth={3} /> : <Check size={12} strokeWidth={3} />
                        ) : (
                          <Plus size={12} strokeWidth={3} />
                        )}
                        {isSportPart
                          ? '记时长'
                          : on
                            ? (dayMode ? '移出' : recMode || planMode ? '已选' : '已加入')
                            : dayMode
                              ? '加进'
                              : recMode
                                ? '选它'
                                : planMode
                                  ? '选上'
                                  : '加进今天'}
                      </span>
                    </button>
                    {isSportPart ? null : (
                      <button
                        type="button"
                        onClick={() => onToggleFavorite?.(action.id)}
                        aria-pressed={fav}
                        aria-label={fav ? '取消收藏' : '收藏'}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full active:scale-90"
                      >
                        <Heart
                          size={17}
                          strokeWidth={2}
                          className={fav ? 'text-[#b8893b]' : 'text-[#7f725d]'}
                          fill={fav ? '#c9a24b' : 'none'}
                        />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {filteredActions.length > PAGE_SIZE && (
              <Pager
                total={filteredActions.length}
                page={currentPage}
                pageSize={PAGE_SIZE}
                onPage={goPage}
                label="动作列表分页"
              />
            )}

            {!filteredActions.length && (
              <div className="mt-3 rounded-2xl border border-dashed border-[#e6dcc7] bg-[#fffdf8] px-6 py-10 text-center">
                <Search size={20} className="mx-auto text-[#8a7c67]" />
                <p className="mt-2 text-xs font-medium text-[#6b6254]">没有找到相关动作</p>
              </div>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
