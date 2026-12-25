import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'lucide-react';
import { activeAccountKey, loadState, setActiveAccountKey, initialState, saveState } from './store.js';
import { buildFramework } from './engine/week.js';
import { addPlannedSet, buildSheet, cutPlannedSet, moveSlot, swapSlotExercise, toggleDropSet, wantAreasOf } from './engine/day.js';
import { buildWeekPlan, fwForWeek, mondayOf, moveDay, planKey, setDayExercises } from './engine/weekplan.js';
import { syncTodayAfterDayEdit } from './engine/planEdits.js';
import { recoveryAdvice } from './engine/recovery.js';
import { applyCoachActions } from './coach/plan.js';
import { todayIso, weekdayOf } from './engine/time.js';
import { byId } from './engine/exercises.js';
// 一级页面都在 pages/，可复用组件在 components/，业务引擎在 engine/
import WelcomePage from './pages/WelcomePage.jsx';
import SplashPage from './pages/SplashPage.jsx';
import OnboardingPage from './pages/OnboardingPage.jsx';
import TrainingPage from './pages/TrainingPage.jsx';
import SessionPage from './pages/SessionPage.jsx';
import RecordPage from './pages/RecordPage.jsx';
import TrendsPage from './pages/TrendsPage.jsx';
import DietPage from './pages/DietPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import ChangePasswordPage from './pages/ChangePasswordPage.jsx';
import ProfilePage from './pages/ProfilePage';
import MovesPage from './pages/MovesPage';
import PickPage from './pages/PickPage.jsx';
import PlanPage from './pages/PlanPage.jsx';
import CoachPage from './pages/CoachPage.jsx';
import AdjustBoardPage from './pages/AdjustBoardPage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import { pickUpTokenFromHash, readSession, sessionToken, setSessionToken } from './api/account.js';
import { seedDemoIfRequested } from './demo/seedDemo.js';
import { weekdayName } from './engine/goals.js';

// 开发环境：地址带 ?__demo=1 时先灌一份演示数据，再正常读存档
if (import.meta.env.DEV)
    seedDemoIfRequested();

const NAV_TABS = [
    { href: '#/train', label: '运动', ico: 'dumbbell' },
    { href: '#/coach', label: '教练', ico: 'zeus' },
    { href: '#/log', label: '记录', ico: 'log' },
    { href: '#/diet', label: '饮食', ico: 'rice' },
    { href: '#/settings', label: '个人', ico: 'user' }
];
/**
 * 底部板块和板块内的页面都各占一条历史：
 * 返回键按一下，回到刚才操作的那一页。
 */
/** 底部导航的图形标：stroke 走 currentColor，选中态跟着变红 */
function TabIco({ name }) {
    if (name === 'user') {
        return <User className="ico" strokeWidth={1.7} aria-hidden="true"/>;
    }
    const paths = {
        dumbbell: (<>
        <path d="M3.5 9.5v5M6.5 7.5v9M17.5 7.5v9M20.5 9.5v5"/>
        <path d="M6.5 12h11"/>
      </>),
        zeus: (<>
        <path d="M2.5 4.5v4M5.5 6.5h13M21.5 4.5v4"/>
        <path d="M5.5 6.5 9 9M18.5 6.5 15 9"/>
        <circle cx="12" cy="11.4" r="2"/>
        <path d="M12 13.4V17.5M12 17.5l-2.4 4M12 17.5l2.4 4"/>
      </>),
        log: (<>
        <rect x="3.5" y="5" width="17" height="15" rx="3"/>
        <path d="M8 3v4M16 3v4M3.5 10h17"/>
        <path d="M8 14.5h4"/>
      </>),
        rice: (<>
        <path d="M3 12.5h18a9 8 0 0 1-18 0z"/>
        <path d="M5.5 12.5a6.5 4 0 0 1 13 0"/>
        <path d="M8.5 8.5c-.6-1.4-.2-2.4.6-3.2M12.5 8c-.7-1.6-.2-2.8.7-3.7M16 8.7c-.5-1.2-.2-2.1.5-2.8"/>
      </>)
    };
    return (<svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      {paths[name]}
    </svg>);
}
/** 可以路由到的第一级；session、pick、plan 和 setup 不在底部导航里 */
const ROUTES = ['train', 'coach', 'moves', 'log', 'diet', 'settings', 'session', 'pick', 'plan', 'planbuild', 'trends'];
/** 不登录也能进的页面：登录、首次改密和管理端自己的登录入口 */
const GUEST_ROUTES = ['login', 'change-password', 'admin'];
const GUEST_MODE_KEY = 'poxiao.guestMode';
function isGuestActive() {
    try { return sessionStorage.getItem(GUEST_MODE_KEY) === '1'; } catch { return false; }
}
/** 设置里的模块，每个都是一个子页面 */
const SETTINGS_MODULES = ['profile', 'account', 'data', 'safety', 'member'];
/** 饮食里的四个视图，各自是一条子页面地址 */
const DIET_MODULES = ['today', 'food', 'week', 'history'];
const TITLES = {
    train: '训练',
    coach: 'AI 教练',
    planbuild: '调整',
    moves: '动作库',
    log: '训练记录',
    diet: '饮食',
    settings: '个人',
    'settings/account': '账号',
    'settings/data': '数据与备份',
    'settings/safety': '安全边界'
};
function normalize(hash, onboarded) {
    const segs = (hash || '').replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
    const head = segs[0] ?? '';
    // 分步表单要能自己走进去：首屏点了「自动生成训练清单」就是这儿
    if (head === 'setup')
        return 'setup';
    // 管理端独立入口：不要求用户登录/建档，也不进底部导航
    if (head === 'admin')
        return 'admin';
    // 登录页、首次改密页同样不要求先建档：新设备上也能直接把账号登进来
    if (head === 'login')
        return 'login';
    // 首次登录强制改密：登录成功后被标记的账号先落到这里
    if (head === 'change-password')
        return 'change-password';
    if (!onboarded)
        return 'welcome';
    // 老的「今天」「周框架」两个标签合成一个「运动」，「档案」搬进设置，「问」这一页整个删了
    if (head === 'today' || head === 'framework' || head === 'ask')
        return 'train';
    if (head === 'profile')
        return 'settings/profile';
    if (head === 'settings') {
        const sub = segs[1] ?? '';
        return SETTINGS_MODULES.includes(sub) ? `settings/${sub}` : 'settings';
    }
    if (head === 'diet') {
        const sub = segs[1] ?? '';
        return DIET_MODULES.includes(sub) ? `diet/${sub}` : 'diet';
    }
    return ROUTES.includes(head) ? head : 'train';
}
export default function App() {
    // 每次全新打开会话只放一次开屏；切后台、拍照、点别处绝不再反复弹出
    const [splash, setSplash] = useState(() => {
        if (isAdminHash())
            return 0;
        if (/^#\/(login|change-password)\b/.test(window.location.hash))
            return 0;
        if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('__dev'))
            return 0;
        try {
            if (sessionStorage.getItem('poxiao.splashShown') === '1')
                return 0;
        } catch {}
        return 1;
    });
    const finishSplash = () => {
        try {
            sessionStorage.setItem('poxiao.splashShown', '1');
        } catch {}
        setSplash(0);
    };
    // 直接打开 #/admin 时不放用户开屏；从别处跳到管理端时也把开屏收掉
    useEffect(() => {
        const onHash = () => {
            if (isAdminHash())
                setSplash(0);
        };
        window.addEventListener('hashchange', onHash);
        return () => window.removeEventListener('hashchange', onHash);
    }, []);
    return (<>
      {splash ? <SplashPage key={splash} onEnter={finishSplash} /> : null}
      <AppInner />
    </>);
}
function isAdminHash() {
    return /^#\/admin(\/|$)/.test(window.location.hash || '');
}
/** 桌面左侧导航：只在 ≥900px 出现，手机上仍走底部 Tab */
function DesktopSide({ tab, isLoggedIn, onGo, onLogin }) {
    return (<aside className="desktop-side" aria-label="桌面导航">
      <div className="side-brand">
        <span>LIAN · FITPLAN</span>
        <b>练</b>
      </div>
      <nav className="side-nav">
        {NAV_TABS.map((t) => (<button key={t.href} aria-current={tab === t.href.replace('#/', '') ? 'page' : undefined} onClick={() => onGo(t.href)}>
            <TabIco name={t.ico}/>
            <span>{t.label}</span>
          </button>))}
      </nav>
      <div className="side-account">
        <span className={`side-dot${isLoggedIn ? ' on' : ''}`} aria-hidden="true"/>
        <div className="side-account-text">
          <b>{isLoggedIn ? '已登录' : '未登录'}</b>
          <small>{isLoggedIn ? '账号与云端备份' : '登录后同步订阅'}</small>
        </div>
        <button onClick={() => (isLoggedIn ? onGo('#/settings') : onLogin())}>
          {isLoggedIn ? '账号' : '登录'}
        </button>
      </div>
      <p className="side-foot">训练记录默认只存在这台设备</p>
    </aside>);
}
function AppInner() {
    const [state, setState] = useState(() => loadState());
    const [isLoggedIn, setIsLoggedIn] = useState(() => {
        try {
            return Boolean(sessionToken());
        }
        catch {
            return false;
        }
    });
    /** 登录过就不再把开头的欢迎页顶出来：换了设备登同一个账号也是直接进运动页 */
    const entered = state.onboardingDone || isLoggedIn;
    const [route, setRoute] = useState(() => {
        const next = normalize(window.location.hash, entered);
        // 没登录就先把人挡在登录页：管理员和登录/改密页本身除外
        if (!isLoggedIn && !isGuestActive() && !GUEST_ROUTES.includes(next)) {
            history.replaceState(null, '', '#/login');
            return 'login';
        }
        return next;
    });
    /** 应用内历史层数：0 表示当前这一页没有可回退的应用内上一页 */
    const navDepthRef = useRef(0);
    if (!navDepthRef.current && Number.isFinite(Number(window.history.state?.__fitplanNav)))
        navDepthRef.current = Math.max(0, Number(window.history.state.__fitplanNav));
    /** 记一条运动时，动作要去「动作」页挑；这里存着还没提交的那一条 */
    const [recPick, setRecPick] = useState(null);
    /** 调整页 → 动作库：给某一天挑动作 / 给智能安排挑动作。 */
    const [dayPick, setDayPick] = useState(null);
    const [planPick, setPlanPick] = useState(null);
    const [planPickResult, setPlanPickResult] = useState(null);
    useEffect(() => {
        // 给当前历史记录盖上应用内层数，刷新后仍知道能不能退一步
        try {
            window.history.replaceState({ ...(window.history.state || {}), __fitplanNav: navDepthRef.current }, '', window.location.href);
        }
        catch {
            /* 历史记录不可写时只影响返回优化 */
        }
    }, []);
    useEffect(() => {
        const onHash = () => {
            const depth = Number(window.history.state?.__fitplanNav);
            if (Number.isFinite(depth))
                navDepthRef.current = Math.max(0, depth);
            let next = normalize(window.location.hash, state.onboardingDone || isLoggedIn);
            // 令牌没了还想去训练页：直接改回登录页，别把应用界面露出来
            if (!sessionToken() && !isGuestActive() && !GUEST_ROUTES.includes(next)) {
                history.replaceState(null, '', '#/login');
                next = 'login';
            }
            setRoute(next);
        };
        window.addEventListener('hashchange', onHash);
        window.addEventListener('popstate', onHash);
        return () => {
            window.removeEventListener('hashchange', onHash);
            window.removeEventListener('popstate', onHash);
        };
    }, [state.onboardingDone, isLoggedIn]);
    // 设置页拿到真实令牌后，同步成登录态；Mock 登录则直接写本地标记。
    useEffect(() => {
        if (sessionToken())
            setIsLoggedIn(true);
    }, [route]);
    // 支付宝登录回来时令牌挂在 URL 片段上：收进 localStorage、把地址栏洗干净
    useEffect(() => {
        if (pickUpTokenFromHash()) {
            setIsLoggedIn(true);
            setRoute(normalize('#/settings', true));
        }
    }, [state.onboardingDone]);
    useEffect(() => {
        saveState(state);
    }, [state]);
    const go = useCallback((href, options = {}) => {
        // 没有令牌时只放行登录/改密/管理端，其余地址一律回登录页
        if (!sessionToken() && !isGuestActive() && !GUEST_ROUTES.includes(normalize(href, true)))
            href = '#/login';
        // 每次进入新页面都留一条历史，返回键按一下就回到刚才那一页；
        // 完成流程时可用 replace 收掉中间页，避免返回时在两层之间来回跳。
        if (href !== window.location.hash) {
            if (options?.replace === true) {
                window.history.replaceState({ ...(window.history.state || {}), __fitplanNav: navDepthRef.current }, '', href);
            }
            else {
                navDepthRef.current += 1;
                window.history.pushState({ __fitplanNav: navDepthRef.current }, '', href);
            }
        }
        setRoute(normalize(href, true));
    }, []);
    /** 返回刚才操作的那一页；从外部直接打开、没有上一页时退回指定页面 */
    const goBack = useCallback((fallbackHref = '#/train') => {
        if (navDepthRef.current > 0) {
            window.history.back();
            return;
        }
        go(fallbackHref, { replace: true });
    }, [go]);
    /** 教练的改计划 / 记一笔：应用引擎给出的新状态。 */
    const applyCoach = useCallback((next) => {
        setState(next);
    }, []);
    /** 调整页：拖动某天到另一天。 */
    const moveWeekDays = useCallback((from, to) => {
        setState((s) => ({ ...s, weekPlan: moveDay(s.weekPlan, from, to) }));
    }, []);
    /** 调整页：增删某天的动作，后面进训练页时会同步今天的执行表。 */
    const applyWeekEdits = useCallback((edits) => {
        setState((s) => {
            let weekPlan = s.weekPlan;
            for (const [date, ids] of Object.entries(edits))
                weekPlan = setDayExercises(weekPlan, date, ids);
            return { ...s, weekPlan };
        });
    }, []);
    /** 智能安排：按所选分化和自选动作重排本周。 */
    const applyModePlan = useCallback((method, picks) => {
        setState((s) => {
            const profile = { ...s.profile, method, methodPicks: [...new Set(picks)] };
            const framework = buildFramework(profile, profile.goal ?? null, { id: s.framework?.id, startDate: s.framework?.startDate }, s.favorites);
            const weekPlan = buildWeekPlan(framework, mondayOf(todayIso()));
            return { ...s, profile, framework, weekPlan, sheets: s.sheets.filter((x) => x.date !== todayIso()) };
        });
        goBack('#/train');
    }, [goBack]);
    // 带着「首次改密」标记的会话刷新页面、换设备进来：也直接落到改密页
    useEffect(() => {
        if (!isLoggedIn)
            return;
        if (/^#\/(admin|login|change-password)\b/.test(window.location.hash))
            return;
        let cancelled = false;
        readSession()
            .then((s) => {
            if (cancelled)
                return;
            // 老版本只存了 token，没存账号工作区键；刷新后先用服务端返回的账号键对齐，
            // 否则会把游客工作区误当成已登录账号的数据展示。
            const serverKey = String(s?.accountKey ?? '').trim();
            if (serverKey && serverKey !== activeAccountKey()) {
                setActiveAccountKey(serverKey);
                const scoped = loadState(serverKey);
                setState(scoped);
                if (!scoped.onboardingDone && route === 'train')
                    go('#/setup', { replace: true });
            }
            if (s?.mustChangePassword)
                go('#/change-password');
        })
            .catch((e) => {
            // 令牌过期或已失效：清掉本机令牌，回到登录页
            if (cancelled || e?.status !== 401)
                return;
            setSessionToken(null);
            try { saveState(state); } catch {}
            setActiveAccountKey('');
            setState(initialState());
            setIsLoggedIn(false);
            go('#/login');
        });
        return () => {
            cancelled = true;
        };
    }, [isLoggedIn, go]);
    const today = todayIso();
    const sheet = useMemo(() => state.sheets.find((s) => s.date === today) ?? null, [state.sheets, today]);
    const recovery = useMemo(() => {
        try {
            return recoveryAdvice(state, today);
        }
        catch {
            return null;
        }
    }, [state, today]);
    // 自选动作只管一天：昨天点的不会跑到今天来
    const pickedToday = useMemo(() => (state.pickedDate === today ? state.picked : []), [state.picked, state.pickedDate, today]);
    const patch = useCallback((p) => setState((s) => ({ ...s, ...p })), []);
    /** 全局反馈条：成功提示一条文字；带撤销时 8 秒，否则 5 秒自动收。 */
    const [toast, setToast] = useState(null);
    const toastTimerRef = useRef(null);
    const stateRef = useRef(state);
    stateRef.current = state;
    const showToast = useCallback((text, undo) => {
        if (toastTimerRef.current)
            window.clearTimeout(toastTimerRef.current);
        setToast({ id: Date.now(), text, undo });
        toastTimerRef.current = window.setTimeout(() => setToast(null), undo ? 8000 : 5000);
    }, []);
    const dismissToast = useCallback(() => {
        if (toastTimerRef.current)
            window.clearTimeout(toastTimerRef.current);
        setToast(null);
    }, []);
    useEffect(() => () => {
        if (toastTimerRef.current)
            window.clearTimeout(toastTimerRef.current);
    }, []);
    /** 换页时收掉全局反馈条，不让它跟着旧页面漂到新页面。 */
    useEffect(() => {
        dismissToast();
    }, [route, dismissToast]);
    /** 今早睡眠 / 酸痛 / 疲劳 / 压力：可只填知道的，同一字段再点一下就是清掉。 */
    const saveReadiness = useCallback((patch) => {
        setState((s) => {
            const list = s.readinessLogs ?? [];
            const mine = list.filter((x) => x.date === today);
            const base = mine.slice().sort((a, b) => String(a.ts ?? '').localeCompare(String(b.ts ?? ''))).at(-1);
            const ts = new Date().toISOString();
            const merged = { ...(base ?? { id: `readiness-${Date.now().toString(36)}`, date: today }), ...patch, ts };
            const out = { id: merged.id, date: today, ts };
            for (const key of ['sleep', 'soreness', 'fatigue', 'stress']) {
                const n = Number(merged[key]);
                if (merged[key] != null && Number.isFinite(n) && n >= 1 && n <= 3)
                    out[key] = n;
            }
            const areas = Array.isArray(merged.sorenessAreas)
                ? [...new Set(merged.sorenessAreas.filter((x) => typeof x === 'string'))]
                : [];
            if (out.soreness != null && out.soreness < 3 && areas.length)
                out.sorenessAreas = areas;
            const hasValue = ['sleep', 'soreness', 'fatigue', 'stress'].some((key) => out[key] != null);
            return { ...s, readinessLogs: [...list.filter((x) => x.date !== today), ...(hasValue ? [out] : [])] };
        });
    }, [today]);
    /**
     * 采用恢复建议：
     * - 减量 = 这一天每个动作少 1 组（setsCut），以后生成这一天的表时生效；
     * - 休息 = 这一天改成休息日，今天的表同步收掉计划行，已记的组和历史记录不动。
     */
    const applyRecovery = useCallback((date, mode) => {
        const before = stateRef.current;
        const baseWeek = before.weekPlan;
        if (!baseWeek?.days || !(date in baseWeek.days) || !baseWeek.days[date])
            return;
        const current = baseWeek.days[date];
        const currentIds = current.exerciseIds ?? [];
        const nextDay = mode === 'rest'
            ? null
            : { ...current, setsCut: Math.max(1, Math.min(3, Number(current.setsCut) || 1)) };
        let next = {
            ...before,
            weekPlan: { ...baseWeek, days: { ...baseWeek.days, [date]: nextDay } }
        };
        let label = mode === 'rest' ? '改成休息日' : '减量，每个动作少 1 组';
        if (date === today) {
            if (mode === 'rest') {
                next = syncTodayAfterDayEdit(next, date, currentIds, [], today);
            }
            else {
                const todaySheet = next.sheets.find((x) => x.date === today);
                const logged = todaySheet ? next.setLogs.some((l) => l.sheetId === todaySheet.id) : false;
                // 还没开练就丢掉今天这张旧表，回到运动页会按减量后的计划重排；开练了就不换 sheetId
                if (todaySheet && !logged)
                    next = { ...next, sheets: next.sheets.filter((x) => x.date !== today) };
                else if (todaySheet && logged)
                    label = '减量已记入计划，今天已开练的表不重建';
            }
        }
        setState(next);
        showToast(`已采用恢复建议：${label}`, () => setState(before));
    }, [showToast, today]);
    const weekStart = mondayOf(today);
    // 周计划层跟着框架走：框架重排或换周就重铺日期，拖拽和改动作只动这一层
    useEffect(() => {
        setState((s) => {
            if (!s.framework)
                return s.weekPlan ? { ...s, weekPlan: null } : s;
            if (s.weekPlan && s.weekPlan.weekStart === weekStart && s.weekPlan.key === planKey(s.framework))
                return s;
            return { ...s, weekPlan: buildWeekPlan(s.framework, weekStart) };
        });
    }, [state.framework, weekStart]);
    // 进运动页就直接看到计划：今天还没有表就按周计划层自动排一张，不用先点生成
    useEffect(() => {
        if (route.split('/')[0] !== 'train' || !state.onboardingDone)
            return;
        setState((s) => {
            if (!s.framework || !s.weekPlan || s.sheets.some((x) => x.date === today))
                return s;
            const next = buildSheet(s.profile, fwForWeek(s.framework, s.weekPlan), { totalMinutes: null, wantArea: null, wantAreas: [] }, s.setLogs, today, {
                picked: s.pickedDate === today ? s.picked : [],
                acts: s.activityLogs,
                skipped: []
            });
            return { ...s, sheets: [...s.sheets, next].sort((a, b) => (a.date < b.date ? -1 : 1)) };
        });
    }, [route, state.onboardingDone, state.framework, state.weekPlan, today]);
    const finishOnboarding = useCallback((profile, _goal, framework) => {
        setState((s) => ({
            ...s,
            profile,
            // 从设置里的「我的档案」进来改数据时，沿用原来框架的开始日期，不然第几周会被清零
            framework: s.framework && framework ? { ...framework, id: s.framework.id, startDate: s.framework.startDate, createdAt: s.framework.createdAt ?? framework.createdAt } : framework,
            onboardingDone: true
        }));
        go('#/train', { replace: true });
    }, [go]);
    /** 首屏选「直接开始使用」：一个问题都不问，进运动页就能开始 */
    const chooseDirect = useCallback(() => {
        setState((s) => ({ ...s, onboardingDone: true }));
        go('#/train', { replace: true });
    }, [go]);
    /** 首屏选「自动生成训练清单」：先把那两问答了（每问都能跳过），答完才排框架 */
    const choosePlan = useCallback(() => go('#/setup'), [go]);
    const regenerateFramework = useCallback(() => {
        setState((s) => {
            if (!s.profile.goal)
                return s;
            return {
                ...s,
                framework: buildFramework(s.profile, s.profile.goal, { id: s.framework?.id, startDate: s.framework?.startDate }, s.favorites)
            };
        });
    }, []);
    const upsertSheet = useCallback((next, logs) => {
        setState((s) => {
            const others = s.sheets.filter((x) => x.date !== next.date);
            return {
                ...s,
                sheets: [...others, next].sort((a, b) => (a.date < b.date ? -1 : 1)),
                setLogs: logs ?? s.setLogs
            };
        });
    }, []);
    const generateToday = useCallback((input, keepSkipped = []) => {
        // 自由训练：framework 为 null、或者你选了「今天自由练」，都按点的部位/动作现排
        const base = fwForInput(state.framework, input);
        const next = buildSheet(state.profile, base ? fwForWeek(state.framework, state.weekPlan) : null, input, state.setLogs, today, {
            picked: pickedToday,
            acts: state.activityLogs,
            skipped: keepSkipped
        });
        upsertSheet(next);
        return next;
    }, [state.framework, state.weekPlan, state.profile, state.setLogs, state.activityLogs, today, pickedToday, upsertSheet]);
    /**
     * 覆盖式训练：从「今天练哪里」回来后，今天这张表和周历上今天的主题都以新选择为准。
     * 这里故意不把周框架交给 buildSheet —— 用户明确改过的部位，不能被原来的训练日安排稀释。
     */
    const overrideToday = useCallback((areas, free) => {
        const clean = [...new Set((areas ?? []).filter(Boolean))];
        setState((s) => {
            const input = { totalMinutes: null, wantArea: clean[0] ?? null, wantAreas: clean, free: Boolean(free), direct: false, override: true };
            const built = buildSheet(s.profile, null, input, s.setLogs, today, {
                picked: s.pickedDate === today ? s.picked : [],
                acts: s.activityLogs,
                skipped: []
            });
            const focus = clean.length ? clean.join(' / ') : '自由安排';
            const next = { ...built, focus };
            const actionIds = [...new Set(next.slots
                    .filter((x) => x.exId && x.kind !== 'warmupGeneral' && x.kind !== 'warmupMobility' && x.kind !== 'cooldown')
                    .map((x) => x.exId))];
            const weekStart = mondayOf(today);
            const baseWeek = s.weekPlan ?? buildWeekPlan(s.framework, weekStart);
            const day = {
                ...(baseWeek.days?.[today] ?? {}),
                weekday: weekdayOf(today),
                role: clean.length ? clean.join('+') : '自选',
                focus,
                headline: `今天按你的选择：${focus}`,
                mainLiftId: next.slots.find((x) => x.kind === 'main')?.exId ?? actionIds[0] ?? null,
                exerciseIds: actionIds,
                substitutions: [],
                warmupMin: 0,
                mainMin: 0,
                cardioMin: Math.round(next.slots.filter((x) => x.kind === 'cardio').reduce((n, x) => n + x.durationSec, 0) / 60),
                cooldownMin: 0
            };
            return {
                ...s,
                sheets: [...s.sheets.filter((x) => x.date !== today), next].sort((a, b) => (a.date < b.date ? -1 : 1)),
                weekPlan: {
                    ...baseWeek,
                    weekStart: baseWeek.weekStart ?? weekStart,
                    key: baseWeek.key ?? planKey(s.framework),
                    days: { ...baseWeek.days, [today]: day }
                }
            };
        });
        goBack('#/train');
    }, [today, goBack]);
    /**
     * 自由训练：表上只有你自己点过的动作，一个都没点就是一张空表。
     * 今天的表已经记过组就不重建 —— 换一张表等于换 sheetId，上午记的组就找不到家了。
     */
    const startDirect = useCallback(() => {
        setState((s) => {
            const cur = s.sheets.find((x) => x.date === today) ?? null;
            const picks = s.pickedDate === today ? s.picked : [];
            const logged = cur ? s.setLogs.some((l) => l.sheetId === cur.id) : false;
            // 已经记过组的表不重建（重建会换 sheetId，上午记的组就找不到家了），只把新点的动作接在表尾
            if (cur && logged) {
                const merged = withPickedExtras(cur, picks, s.profile, s.setLogs, s.activityLogs, today);
                return merged === cur ? s : { ...s, sheets: s.sheets.map((x) => (x.date === today ? merged : x)) };
            }
            const next = buildSheet(s.profile, null, { totalMinutes: null, wantArea: null, wantAreas: [], direct: true }, s.setLogs, today, {
                picked: picks,
                acts: s.activityLogs,
                skipped: []
            });
            const merged = cur ? { ...next, id: cur.id } : next;
            return { ...s, sheets: [...s.sheets.filter((x) => x.date !== today), merged].sort((a, b) => (a.date < b.date ? -1 : 1)) };
        });
        go('#/session');
    }, [today, go]);
    /** 加动作：在这一屏里挑，挑完直接回训练，不去「动作」标签页 */
    const openPick = useCallback(() => {
        if (!sheet) {
            generateToday({ totalMinutes: null, wantArea: null, wantAreas: [], direct: true }, []);
        }
        go('#/pick');
    }, [sheet, generateToday, go]);
    /** 某一行今天不练：这一行直接从今天的清单里去掉，组数不再算进分母 */
    const toggleSkip = useCallback((slotId) => {
        setState((s) => ({
            ...s,
            sheets: s.sheets.map((x) => x.date === today
                ? { ...x, skipped: x.skipped.includes(slotId) ? x.skipped.filter((i) => i !== slotId) : [...x.skipped, slotId] }
                : x)
        }));
    }, [today]);
    const addSet = useCallback((slotId) => {
        if (!sheet)
            return;
        upsertSheet(addPlannedSet(sheet, slotId));
    }, [sheet, upsertSheet]);
    const cutSet = useCallback((slotId, setIdx) => {
        if (!sheet)
            return;
        const next = cutPlannedSet(sheet, slotId, setIdx, state.setLogs);
        upsertSheet(next.sheet, next.logs);
    }, [sheet, state.setLogs, upsertSheet]);
    const dropSet = useCallback((slotId) => {
        if (!sheet)
            return;
        const next = toggleDropSet(sheet, slotId, state.setLogs);
        upsertSheet(next.sheet, next.logs);
    }, [sheet, state.setLogs, upsertSheet]);
    /** 拖卡片改这一天的动作顺序 */
    const reorder = useCallback((dragId, overId) => {
        if (!sheet)
            return;
        upsertSheet(moveSlot(sheet, dragId, overId));
    }, [sheet, upsertSheet]);
    const swap = useCallback((slotId, newExId) => {
        if (!sheet)
            return;
        const base = fwForInput(state.framework, sheet.input);
        const next = swapSlotExercise(state.profile, base ? fwForWeek(state.framework, state.weekPlan) : null, sheet, slotId, newExId, state.setLogs, pickedToday, state.activityLogs, sheet.skipped);
        upsertSheet(next);
    }, [sheet, state.framework, state.weekPlan, state.profile, state.setLogs, state.activityLogs, pickedToday, upsertSheet]);
    const startWorkout = useCallback(() => {
        setState((s) => {
            const cur = s.sheets.find((x) => x.date === today) ?? null;
            if (!cur)
                return s;
            // 表上还是原来的框架动作时，把「本次训练」点进来的动作补进去，开始训练就能看到
            const merged = withPickedExtras(cur, s.pickedDate === today ? s.picked : [], s.profile, s.setLogs, s.activityLogs, today);
            return merged === cur ? s : { ...s, sheets: s.sheets.map((x) => (x.date === today ? merged : x)) };
        });
        if (!sheet)
            generateToday({ totalMinutes: null, wantArea: null, wantAreas: [] }, []);
        go('#/session');
    }, [sheet, generateToday, go, today]);
    /**
     * 「动作」页点「＋今天」：只改今天，换天自动作废。已有的表如果没有记录就立刻重排，
     * 已经有记录就不动它，免得你标过的组被新的 slotId 冲掉。
     */
    const togglePick = useCallback((exId) => {
        setState((s) => {
            const base = s.pickedDate === today ? s.picked : [];
            const next = base.includes(exId) ? base.filter((x) => x !== exId) : [...base, exId];
            const todaySheet = s.sheets.find((x) => x.date === today) ?? null;
            const logged = todaySheet ? s.setLogs.some((l) => l.sheetId === todaySheet.id) : false;
            const sheets = todaySheet && !logged
                ? s.sheets.map((x) => x.date === today
                    ? buildSheet(s.profile, fwForInput(s.framework, x.input) ? fwForWeek(s.framework, s.weekPlan) : null, x.input, s.setLogs, x.date, {
                        overrides: x.overrides,
                        picked: next,
                        acts: s.activityLogs,
                        skipped: x.skipped,
                        protectIds: x.slots.map((sl) => sl.exId).filter(Boolean)
                    })
                    : x)
                : todaySheet
                    ? s.sheets.map((x) => (x.date === today
                        ? withPickedExtras(withoutUnpickedExtras(x, next), next, s.profile, s.setLogs, s.activityLogs, today)
                        : x))
                    : s.sheets;
            return { ...s, picked: next, pickedDate: today, sheets };
        });
    }, [today]);
    /**
     * 收藏就立刻影响本周计划：重排一遍框架，收藏的动作优先顶掉同主动肌的默认动作。
     * 动作一个都没变时保留原框架，免得白冲掉本周在计划表里拖过的顺序。
     */
    const toggleFavorite = useCallback((exId) => {
        setState((s) => {
            const favorites = s.favorites.includes(exId) ? s.favorites.filter((x) => x !== exId) : [...s.favorites, exId];
            const goal = s.profile.goal ?? null;
            if (!goal || !s.framework)
                return { ...s, favorites };
            const framework = buildFramework(s.profile, goal, { id: s.framework.id, startDate: s.framework.startDate }, favorites);
            const same = framework.days.length === s.framework.days.length
                && framework.days.every((d, i) => d.exerciseIds.join('|') === s.framework.days[i].exerciseIds.join('|'));
            return { ...s, favorites, framework: same ? s.framework : framework };
        });
    }, []);
    const addLogs = useCallback((logs) => {
        setState((s) => {
            const incoming = new Map();
            const extra = [];
            for (const l of logs ?? []) {
                if (l && l.sheetId != null && l.slotId != null && l.setIdx != null) {
                    incoming.set(`${l.sheetId}|${l.slotId}|${l.setIdx}`, l);
                } else if (l) {
                    extra.push(l);
                }
            }
            const next = s.setLogs.map((l) => {
                const k = l && l.sheetId != null && l.slotId != null && l.setIdx != null
                    ? `${l.sheetId}|${l.slotId}|${l.setIdx}`
                    : null;
                if (k && incoming.has(k)) {
                    const replacement = incoming.get(k);
                    incoming.delete(k);
                    return replacement;
                }
                return l;
            });
            return { ...s, setLogs: [...next, ...incoming.values(), ...extra] };
        });
    }, []);
    const addActivity = useCallback((a) => {
        setState((s) => ({ ...s, activityLogs: [...s.activityLogs, a] }));
    }, []);
    /** 从记录页跳到「动作」页挑动作：先记住是给哪天挑 */
    const startRecPick = useCallback((date) => {
        setRecPick((r) => r ?? { date, exIds: [] });
        go('#/moves');
    }, [go]);
    const toggleRecPick = useCallback((exId) => {
        setRecPick((r) => (r ? { ...r, exIds: r.exIds.includes(exId) ? r.exIds.filter((x) => x !== exId) : [...r.exIds, exId] } : r));
    }, []);
    /** 挑完回记录页；清空是提交那条记录之后做的 */
    const endRecPick = useCallback(() => goBack('#/log'), [goBack]);
    const clearRecPick = useCallback(() => setRecPick(null), []);
    const startDayPick = useCallback((date, ids) => {
        setDayPick({ date, ids: Array.isArray(ids) ? [...ids] : [] });
        setPlanPick(null);
        go('#/moves');
    }, [go]);
    const toggleDayPick = useCallback((exId) => {
        setDayPick((p) => (p ? { ...p, ids: p.ids.includes(exId) ? p.ids.filter((x) => x !== exId) : [...p.ids, exId] } : p));
    }, []);
    const finishDayPick = useCallback(() => {
        if (!dayPick)
            return;
        applyWeekEdits({ [dayPick.date]: dayPick.ids });
        setDayPick(null);
        goBack('#/planbuild');
    }, [dayPick, applyWeekEdits, goBack]);
    const startPlanPick = useCallback((ids, method) => {
        setPlanPick({ ids: Array.isArray(ids) ? [...ids] : [], method: method ?? null });
        setDayPick(null);
        go('#/moves');
    }, [go]);
    const togglePlanPick = useCallback((exId) => {
        setPlanPick((p) => (p ? { ...p, ids: p.ids.includes(exId) ? p.ids.filter((x) => x !== exId) : [...p.ids, exId] } : p));
    }, []);
    const finishPlanPick = useCallback(() => {
        if (!planPick)
            return;
        setPlanPickResult({ ids: planPick.ids, method: planPick.method ?? null });
        setPlanPick(null);
        goBack('#/planbuild');
    }, [planPick, goBack]);
    /** 记录页里「记下」一条：先落库，再把这次挑选清干净，下次进来自动回到日历而不是添加入口 */
    const addActivityFromLog = useCallback((a) => {
        addActivity(a);
        clearRecPick();
        showToast('已记一笔');
    }, [addActivity, clearRecPick, showToast]);
    const handleLogout = useCallback(() => {
        setSessionToken(null);
        setIsLoggedIn(false);
        // 退出后统一回登录页：应用里的任何页面都不允许未登录停留
        go('#/login', { replace: true });
    }, [go]);
    const removeActivity = useCallback((id) => {
        const before = stateRef.current;
        setState((s) => ({ ...s, activityLogs: s.activityLogs.filter((x) => x.id !== id) }));
        showToast('已删除这条运动记录', () => setState(before));
    }, [showToast]);
    /** 记录页左滑删掉一条按组记录：只清这一天这个动作的组，不动别的 */
    const removeExercise = useCallback((date, exId) => {
        const before = stateRef.current;
        setState((s) => ({ ...s, setLogs: s.setLogs.filter((l) => !(l.date === date && l.exId === exId)) }));
        showToast(`已删除「${byId(exId)?.name ?? '该动作'}」的记录`, () => setState(before));
    }, [showToast]);
    /** 删掉这天的记录：按组记的组和自己记的运动一起清掉，那张表本身留着 */
    const removeDayLogs = useCallback((date) => {
        const before = stateRef.current;
        setState((s) => ({
            ...s,
            setLogs: s.setLogs.filter((l) => l.date !== date),
            activityLogs: s.activityLogs.filter((a) => a.date !== date)
        }));
        showToast('已删除这一天的记录', () => setState(before));
    }, [showToast]);
    const addMeal = useCallback((m) => {
        setState((s) => ({ ...s, mealLogs: [...s.mealLogs, m] }));
        showToast('已记录这一餐');
    }, [showToast]);
    const removeMeal = useCallback((id) => {
        const before = stateRef.current;
        setState((s) => ({ ...s, mealLogs: s.mealLogs.filter((x) => x.id !== id) }));
        showToast('已删除这条饮食记录', () => setState(before));
    }, [showToast]);
    /** 同一天再记一次体重/腰围就覆盖那一天，不堆重复点 */
    const saveMeasure = useCallback((entry) => {
        setState((s) => ({
            ...s,
            measureLogs: [
                ...s.measureLogs.filter((x) => x.date !== entry.date),
                entry
            ].sort((a, b) => a.date.localeCompare(b.date))
        }));
    }, []);
    const saveSettings = useCallback((settings) => patch({ settings }), [patch]);
    const importState = useCallback((next) => {
        setState(next);
        const target = next.onboardingDone ? '#/train' : '#/welcome';
        setRoute(normalize(target, next.onboardingDone));
        window.location.hash = target;
    }, []);
    if (route === 'welcome') {
        return <WelcomePage onDirect={chooseDirect} onPlan={choosePlan}/>;
    }
    if (route === 'setup') {
        return <OnboardingPage initial={state.profile} settings={state.settings} favorites={state.favorites} editing={false} onDone={finishOnboarding}/>;
    }
    // 独立登录页：整屏，不套底部导航；登录成功后回运动页
    if (route === 'login') {
        return (<LoginPage onLoggedIn={(acctKey) => {
                try { sessionStorage.removeItem(GUEST_MODE_KEY); } catch { /* ignore */ }
                if (acctKey) setActiveAccountKey(acctKey);
                const nextState = loadState();
                setState(nextState);
                setIsLoggedIn(true);
                go(nextState.onboardingDone ? '#/train' : '#/setup', { replace: true });
            }} onGuest={() => {
                try { sessionStorage.setItem(GUEST_MODE_KEY, '1'); } catch { /* ignore */ }
                setActiveAccountKey('');
                const guestState = loadState();
                setState(guestState);
                go(guestState.onboardingDone ? '#/train' : '#/welcome', { replace: true });
            }}/>);
    }
    // 首次登录强制改密：整屏独立，改完才回运动页
    if (route === 'change-password') {
        return (<ChangePasswordPage onDone={() => go('#/train', { replace: true })} onLogout={() => {
                setIsLoggedIn(false);
                go('#/login', { replace: true });
            }}/>);
    }
    // 「我的档案」搬进设置了，但它本身是整屏的分步表单，跟训练执行页一样不套底部导航
    if (route === 'settings/profile') {
        return (<OnboardingPage initial={state.profile} settings={state.settings} favorites={state.favorites} editing onExit={() => goBack('#/settings')} onDone={(profile, _goal, framework) => {
                setState((s) => ({ ...s, profile, framework: s.framework && framework ? { ...framework, id: s.framework.id, startDate: s.framework.startDate, createdAt: s.framework.createdAt ?? framework.createdAt } : (framework ?? null) }));
                goBack('#/settings');
            }}/>);
    }
    // 管理端整屏独立，不套用户底部导航
    if (route === 'admin') {
        return <AdminPage />;
    }
    const askMatch = /[?&]ask=([^&]*)/.exec(typeof window !== 'undefined' ? window.location.hash : '');
    const askParam = askMatch ? decodeURIComponent(askMatch[1]) : '';
    const tab = route.split('/')[0];
    const isTrain = tab === 'train';
    const isBarePage = route === 'log' || route === 'settings' || route === 'coach' || route === 'moves' || route === 'diet' || route.startsWith('diet/');
    const fullPage = route === 'trends' || route === 'session' || route === 'pick' || route === 'plan' || route === 'planbuild';
    const weekNo = state.framework
        ? Math.min(state.framework.weeksTotal, Math.floor((Date.now() - new Date(`${state.framework.startDate}T00:00:00`).getTime()) / 86400000 / 7) + 1)
        : null;
    return (<div className={`app${fullPage ? '' : ' app-shell'}`}>
      {route === 'trends' ? (<TrendsPage state={state} onBack={() => goBack('#/log')} onSaveMeasure={saveMeasure}/>) : route === 'session' ? (<SessionPage sheet={sheet} profile={state.profile} settings={state.settings} logs={state.setLogs} activityLogs={state.activityLogs} sheets={state.sheets} onSwap={swap} onSkip={toggleSkip} onAddSet={addSet} onCutSet={cutSet} onDropSet={dropSet} onAddLogs={addLogs} onExit={() => goBack('#/train')} onGoPick={openPick}/>) : route === 'pick' ? (<PickPage profile={state.profile} picked={pickedToday} favorites={state.favorites} onToggle={togglePick} onDone={() => goBack('#/session')}/>) : route === 'planbuild' ? (<AdjustBoardPage weekPlan={state.weekPlan} profile={state.profile} favorites={state.favorites} returnedPicks={planPickResult?.ids ?? null} returnedMethod={planPickResult?.method ?? null} onConsumePicks={() => setPlanPickResult(null)} onBack={() => goBack('#/train')} onMoveDay={moveWeekDays} onEditDays={applyWeekEdits} onAddExercises={startDayPick} onOpenMoves={startPlanPick} onApply={applyModePlan}/>) : route === 'plan' ? (<PlanPage framework={state.framework} wantAreas={wantAreasOf(sheet?.input ?? { totalMinutes: null, wantArea: null })} todayFocus={state.weekPlan?.days?.[today]?.focus ?? sheet?.focus ?? ''} free={sheet?.input.free ?? false} onBack={() => goBack('#/train')} onGenerate={overrideToday}/>) : (<>
          <DesktopSide tab={tab} isLoggedIn={isLoggedIn} onGo={go} onLogin={() => go('#/login')}/>
          {!isBarePage && (<header className={`topbar${isTrain ? ' train-head' : ''}`}>
            <div>
              <h1>{TITLES[route] ?? TITLES[tab] ?? '运动'}</h1>
              <div className="sub num">
                {todayIso()} {weekdayName(weekdayOf(today))}
                {!isTrain && (state.framework
                ? ` · 第 ${weekNo} 周`
                : ' · 自由训练')}
              </div>
            </div>
          </header>)}
          <main className="screen" style={isBarePage ? { padding: 0, maxWidth: 'none' } : undefined}>
            {tab === 'train' ? (<TrainingPage profile={state.profile} sheet={sheet} weekPlan={state.weekPlan} crossTrain={state.framework?.crossTrain} recovery={recovery} onSaveReadiness={saveReadiness} onApplyRecovery={applyRecovery} favorites={state.favorites} logs={state.setLogs} activities={state.activityLogs} picked={pickedToday} onSkip={toggleSkip} onReorder={reorder} onRegenerateFramework={regenerateFramework} onStart={startWorkout} onStartDirect={startDirect} onGoPlan={() => go('#/planbuild')} onGoSetup={() => go('#/setup')} onGoMoves={() => go('#/moves')} onTogglePick={togglePick}/>) : null}
            {tab === 'coach' ? (<CoachPage state={state} onApply={applyCoach} onGo={go} ask={askParam}/>) : null}
            {tab === 'moves' ? (<MovesPage picked={pickedToday} onTogglePick={togglePick} favorites={state.favorites} onToggleFavorite={toggleFavorite} recPicked={recPick ? recPick.exIds : null} recDate={recPick?.date ?? ''} onToggleRecPick={toggleRecPick} onFinishRecPick={endRecPick} dayPicked={dayPick ? dayPick.ids : null} dayDate={dayPick?.date ?? ''} onToggleDayPick={toggleDayPick} onFinishDayPick={finishDayPick} planPicked={planPick ? planPick.ids : null} onTogglePlanPick={togglePlanPick} onFinishPlanPick={finishPlanPick}/>) : null}
            {tab === 'log' ? (<RecordPage sheets={state.sheets} logs={state.setLogs} activities={state.activityLogs} recPick={recPick} onStartPick={startRecPick} onToggleRecPick={toggleRecPick} onPickDone={endRecPick} onDismissPick={clearRecPick} onAdd={addActivityFromLog} onRemove={removeActivity} onRemoveExercise={removeExercise} onGoToday={() => go('#/train')} onOpenTrends={() => go('#/trends')}/>) : null}
            {tab === 'diet' ? (<DietPage profile={state.profile} meals={state.mealLogs} activities={state.activityLogs} setLogs={state.setLogs} sub={route.split('/')[1] ?? ''} onGo={go} onAdd={addMeal} onRemove={removeMeal} onGoToday={() => go('#/train')} onGoProfile={() => go('#/settings/profile')}/>) : null}
            {tab === 'settings' ? (route === 'settings'
                ? <ProfilePage key={isLoggedIn ? 'auth' : 'guest'} isLoggedIn={isLoggedIn} onLogin={() => go('#/settings/account')} onLogout={handleLogout} onOpenModule={(module) => go(`#/settings/${module}`)} logs={state.setLogs} activityLogs={state.activityLogs} sheets={state.sheets} bodyProfile={state.profile}/>
                : (<SettingsPage state={state} sub={route.split('/')[1]} onGo={go} onSave={saveSettings} onImport={importState} onLoggedOut={handleLogout}/>)) : null}
          </main>
          <nav className="tabbar">
            {NAV_TABS.map((t) => (<button key={t.href} aria-current={tab === t.href.replace('#/', '') ? 'page' : undefined} onClick={() => { clearRecPick(); go(t.href); }}>
                <TabIco name={t.ico}/>
                {t.label}
              </button>))}
          </nav>
        </>)}
      {toast ? (<div className="app-toast" role="status" aria-live="polite">
          <span>{toast.text}</span>
          {toast.undo ? (<button type="button" onClick={() => {
                const undo = toast.undo;
                dismissToast();
                undo?.();
            }}>撤销</button>) : null}
          <button type="button" onClick={dismissToast} aria-label="关闭提示">✕</button>
        </div>) : null}
    </div>);
}
/** 选了「今天自由练」或「直接开始使用」都不把周框架交给引擎：这一张表现排，框架本身不动 */
function fwForInput(fw, input) {
    return input.free || input.direct ? null : fw;
}
/**
 * 把「本次训练」里点了、但今天这张表上还没有的动作接在表尾。
 * 只加行、不重建：重建会换 slotId，已经记过的组就找不到家了。
 */
function withPickedExtras(sheet, pickedIds, profile, logs, acts, today) {
    if (!sheet || !pickedIds?.length)
        return sheet;
    const have = new Set(sheet.slots.map((s) => s.exId).filter(Boolean));
    const missing = [...new Set(pickedIds)].filter((id) => !have.has(id) && byId(id));
    if (!missing.length)
        return sheet;
    const filler = buildSheet(profile, null, { totalMinutes: null, wantArea: null, wantAreas: [], direct: true }, logs, today, {
        picked: missing,
        acts,
        skipped: []
    });
    const extras = filler.slots
        .filter((s) => s.exId && s.kind !== 'warmupGeneral' && s.kind !== 'warmupMobility' && s.kind !== 'cooldown')
        .map((s) => ({ ...s, id: `extra-${s.exId}` }));
    if (!extras.length)
        return sheet;
    // 插在「放松」前面：拉伸还是留在最后一行
    const cool = sheet.slots.findIndex((s) => s.kind === 'cooldown');
    const slots = cool < 0
        ? [...sheet.slots, ...extras]
        : [...sheet.slots.slice(0, cool), ...extras, ...sheet.slots.slice(cool)];
    // 有氧/器械不符这类「为什么没排进来」的说明也带上，执行页能点开看
    const flags = [...new Set([...(sheet.flags ?? []), ...(filler.flags ?? [])])];
    return { ...sheet, slots, flags };
}
/** 取消勾选的动作：只撤掉它自己补进来的那几行，框架原有的行不动 */
function withoutUnpickedExtras(sheet, pickedIds) {
    const keep = new Set(pickedIds);
    const slots = sheet.slots.filter((s) => !String(s.id).startsWith('extra-') || keep.has(s.exId));
    return slots.length === sheet.slots.length ? sheet : { ...sheet, slots };
}
