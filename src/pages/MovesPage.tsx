import { useRef, useState } from 'react';
import type { Swiper as SwiperType } from 'swiper';
import { Swiper, SwiperSlide } from 'swiper/react';
import { EffectCoverflow } from 'swiper/modules';
import { Check, Dumbbell, Heart, Plus, Search, X } from 'lucide-react';
import { BROWSE_AREAS, EXERCISES } from '../engine/exercises.js';
import { Pager } from '../components/ui.jsx';
import 'swiper/css';
import 'swiper/css/effect-coverflow';

type RawExercise = {
  id: string;
  name: string;
  muscles?: string[];
  equipment?: string[];
};

type Exercise = {
  id: string;
  name: string;
  muscle: string;
  equipment: string;
};

type TrainingPart = {
  id: string;
  title: string;
  shortName: string;
  image: string;
  muscles: string;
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
}> = [
  {
    id: 'all',
    title: '全部动作',
    shortName: '全部',
    image:
      'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=900&q=80',
    muscles: '完整动作库 · 7 大部位',
    all: true,
  },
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
];

const PARTS: TrainingPart[] = PART_DEFS.map((part) => ({
  id: part.id,
  title: part.title,
  shortName: part.shortName,
  image: part.image,
  muscles: part.muscles,
  actions: actionsFor(part.keys, part.all),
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
}: {
  picked?: string[];
  onTogglePick?: (exerciseId: string) => void;
  favorites?: string[];
  onToggleFavorite?: (exerciseId: string) => void;
  recPicked?: string[] | null;
  recDate?: string;
  onToggleRecPick?: (exerciseId: string) => void;
  onFinishRecPick?: () => void;
}) {
  const swiperRef = useRef<SwiperType | null>(null);
  const listRef = useRef<HTMLElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const activePart = PARTS[activeIndex] ?? PARTS[0];
  const keyword = query.trim().toLowerCase();
  const recMode = recPicked !== null;
  const activeIds = recMode ? recPicked : picked;
  const toggleActive = recMode ? onToggleRecPick : onTogglePick;
  const todayLabel = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });
  const recLabel = recDate
    ? new Date(`${recDate}T00:00:00`).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })
    : '';
  const filteredActions = activePart.actions.filter(
    (action) =>
      !keyword ||
      action.name.toLowerCase().includes(keyword) ||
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

      <main className="min-h-screen bg-[#F7F2E8] pb-28 text-[#171512]">
        <div className="screen-safe-top mx-auto max-w-md px-4 md:max-w-2xl">
          <header>
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A6423]">
              <Dumbbell size={14} />
              EXERCISE LIBRARY
            </div>
            <h1 className="mt-2 text-[28px] font-extrabold tracking-tight">{recMode ? '挑动作' : '动作库'}</h1>
            <p className="mt-1 text-xs font-medium text-[#6F675A]">
              {recMode ? `给 ${recLabel} 的记录挑动作` : `${todayLabel} · 点一下加入今天`}
            </p>

            {recMode && (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-[#0B1210] px-4 py-3 text-white">
                <span className="text-xs font-bold">
                  已选 <b className="text-base font-extrabold text-[#E6C476]">{recPicked.length}</b> 个动作
                </span>
                <button
                  type="button"
                  onClick={onFinishRecPick}
                  className="rounded-full bg-[#C9A24B] px-4 py-1.5 text-[11px] font-bold text-[#17120A] active:scale-95"
                >
                  选好了
                </button>
              </div>
            )}

            <div className="mt-5 flex h-12 items-center gap-2 rounded-xl bg-[#F1EADD] px-4">
              <Search size={17} className="shrink-0 text-[#6F675A]" />
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="搜索动作、目标肌群或器械"
                className="search-input-reset w-full appearance-none p-0 text-sm text-[#171512] ring-0 placeholder:text-[#6F675A] focus:ring-0"
              />
              {query && (
                <button type="button" onClick={() => { setQuery(''); setPage(1); }} className="shrink-0 text-[#6F675A] active:scale-90" aria-label="清除搜索">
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
              {PARTS.map((part, index) => {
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
                        {part.actions.length} 个动作
                      </span>

                      <span
                        className={`absolute left-4 top-3 h-1 w-8 rounded-full transition-colors ${
                          active ? 'bg-[#C9A24B]' : 'bg-white/30'
                        }`}
                      />

                      <span className="absolute inset-x-0 bottom-0 block p-4">
                        <span className="block text-[11px] font-bold uppercase tracking-[0.2em] text-white/60">
                          TARGET AREA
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
            <p className="mt-1 text-center text-[11px] font-medium text-[#6F675A]">左右滑动切换训练部位</p>
          </div>

          {/* 联动动作列表 */}
          <section className="mt-5 scroll-mt-4" ref={listRef}>
            <div className="flex items-end justify-between">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#6F675A]">ACTIONS</div>
                <h2 className="mt-1 text-lg font-extrabold tracking-tight">
                  {activePart.title} · {filteredActions.length} 个动作
                </h2>
              </div>
              <span className="rounded-full bg-[#F6EDDB] px-2.5 py-1 text-[11px] font-bold text-[#8A6423]">
                {activePart.shortName}
              </span>
            </div>

            <div className="mt-3 grid gap-2 md:grid-cols-2">
              {visibleActions.map((action) => {
                const on = activeIds.includes(action.id);
                const fav = favorites.includes(action.id);
                return (
                  <div
                    key={action.id}
                    className={`flex w-full items-center gap-2 rounded-2xl border pl-4 pr-2 shadow-sm transition-all ${
                      on
                        ? 'border-[#D8B26E] bg-[#FBF5E9]'
                        : 'border-[#EAE2D4] bg-[#FFFDF8] hover:border-[#D8B26E]/50 hover:shadow-md'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleActive?.(action.id)}
                      aria-pressed={on}
                      className="flex min-w-0 flex-1 items-center gap-3 py-3.5 text-left active:scale-[0.99]"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-[#171512]">{action.name}</span>
                        <span className="mt-0.5 block truncate text-[11px] font-medium text-[#6F675A]">
                          {action.muscle} · {action.equipment}
                        </span>
                      </span>
                      <span
                        className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold ${
                          on ? 'bg-[#C9A24B] text-[#17120A]' : 'bg-[#F1EADD] text-[#6F675A]'
                        }`}
                      >
                        {on ? <Check size={12} strokeWidth={3} /> : <Plus size={12} strokeWidth={3} />}
                        {on ? (recMode ? '已选' : '已加入') : recMode ? '选它' : '加进今天'}
                      </span>
                    </button>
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
                        className={fav ? 'text-[#B8893B]' : 'text-[#CFC5B2]'}
                        fill={fav ? '#B8893B' : 'none'}
                      />
                    </button>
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
              <div className="mt-3 rounded-2xl border border-dashed border-[#DDD1BD] bg-[#FFFDF8] px-6 py-10 text-center">
                <Search size={20} className="mx-auto text-[#CFC5B2]" />
                <p className="mt-2 text-xs font-medium text-[#6F675A]">没有找到相关动作</p>
              </div>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
