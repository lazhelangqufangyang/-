import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Camera, ImagePlus, ShieldAlert, Sparkles, X } from 'lucide-react';
import {
    COACH_EXAMPLES,
    PAIN_AREAS,
    bodyPartsOf,
    dateFromText,
    exercisesOf,
    isExplicitCommand,
    looksLikeQuestion,
    parseCommand
} from '../coach/intents.js';
import { applyCoachActions, previewCoachActions } from '../coach/plan.js';
import { parseMeal } from '../coach/meal.js';
import { actionsFromToolCalls } from '../coach/toolCalls.js';
import { aiErrorText, readAiStatus, redFlagOf, routeTools } from '../coach/llm.js';
import { compressMealPhoto } from '../coach/image.js';
import { photoErrorText, recognizeMeal } from '../coach/vision.js';
import { todayIso } from '../engine/time.js';
import CoachMealCard from './CoachMealCard.jsx';
import '../coach/coach.css';

const CHIPS = COACH_EXAMPLES.slice(0, 4);
const THREAD_KEY = 'fitplan.coach.thread';
/** 界面上留多少条消息、每次给模型带多少条历史：太短会显得教练记不住上一句 */
const THREAD_KEEP = 80;
const HISTORY_KEEP = 40;
/** 等模型时输出框里的省略号：用中文句号逐格变长，再从头循环 */
const WRITING_DOTS = ['。', '。。', '。。。'];

function loadThread() {
    try {
        const raw = sessionStorage.getItem(THREAD_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list)
            ? list
                .filter((m) => m && typeof m.text === 'string' && ['user', 'assistant', 'notice'].includes(m.role))
                .map((m) => ({
                ...m,
                // 照片只活在这一轮页面里：data URL 太大，不往 sessionStorage 塞
                image: '',
                meal: m.meal && Array.isArray(m.meal.items) ? m.meal : null
            }))
                .slice(-THREAD_KEEP)
            : [];
    }
    catch {
        return [];
    }
}

/** 只把用户和教练说过的话发给模型；报错提示不算对话内容 */
function historyOf(list) {
    return list
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
        .slice(-HISTORY_KEEP)
        .map((m) => ({ role: m.role, content: m.text.trim() }));
}

function scopeLabel(scope) {
    return scope === 'longterm' ? '以后都这样' : '只改本周';
}

function quotaNotice(remaining, unlimited) {
    return unlimited ? '次数不限' : `今天还能拍 ${remaining} 次`;
}

/** 模型给了 total 就用 total，没给就把逐项区间加起来 */
function mealRange(meal) {
    const low = Number(meal?.total_kcal_low);
    const high = Number(meal?.total_kcal_high);
    if (Number.isFinite(low) && Number.isFinite(high))
        return [low, high];
    const items = Array.isArray(meal?.items) ? meal.items : [];
    return [
        items.reduce((sum, item) => sum + (Number(item.kcal_low) || 0), 0),
        items.reduce((sum, item) => sum + (Number(item.kcal_high) || 0), 0)
    ];
}

/** 一行里的 **加粗** 转成 <b>，其余原样；只做这一种标记，别把模型的话当富文本渲染 */
function inlineBold(line, keyPrefix) {
    const parts = String(line).split(/(\*\*[^*]+\*\*)/g).filter((s) => s !== '');
    return parts.map((part, i) => (part.startsWith('**') && part.endsWith('**')
        ? <b key={`${keyPrefix}-b${i}`}>{part.slice(2, -2)}</b>
        : <span key={`${keyPrefix}-t${i}`}>{part}</span>));
}

/** 教练回复的排版：小标题加粗、以「- 」开头的行排成短列表，其余按段落 */
function CoachText({ text }) {
    const lines = String(text ?? '').split('\n');
    return (<>
      {lines.map((raw, i) => {
            const line = raw.trimEnd();
            if (!line.trim())
                return null;
            const bullet = line.match(/^\s*[-•·]\s+(.*)$/);
            if (bullet) {
                return (<span className="coach-bullet" key={`l${i}`}>
              <i aria-hidden="true">·</i>
              <span>{inlineBold(bullet[1], `l${i}`)}</span>
            </span>);
            }
            return (<span className="coach-line" key={`l${i}`}>{inlineBold(line, `l${i}`)}</span>);
        })}
    </>);
}

/**
 * 教练的交互本体：底部弹层和「教练」Tab 共用这一份。
 * 命令走本地解析与预览；问题才走 /api/ai/chat；照片走 /api/ai/meal-photo。
 */
export default function CoachConsole({ active = true, state, onApply, onGo, onBusyChange, onPhaseChange, variant = 'sheet', initialText = '', photoMode = false, quickAsks = [], onPickQuick }) {
    const [text, setText] = useState('');
    // 饮食页带过来的问题：只预填，不自动发送（AI 次数留给用户自己按）
    useEffect(() => {
        if (initialText)
            setText(initialText);
    }, [initialText]);
    const [busy, setBusy] = useState(false);
    const [writingStep, setWritingStep] = useState(0);
    const [messages, setMessages] = useState(loadThread);
    const [parsed, setParsed] = useState(null);
    // 「部位疼痛」快捷入口：先展开部位选项，再发一句「膝盖疼」这样本机能直接解析的话
    const [painPick, setPainPick] = useState(false);
    // 教练改计划默认就是长期改：用户点「只改本周」才缩到本周
    const [scope, setScope] = useState('longterm');
    const [status, setStatus] = useState(null);
    const [statusReady, setStatusReady] = useState(false);
    // 忙的时候球该演哪一态：问句是搜索，改计划/记录是处理
    const [pendingKind, setPendingKind] = useState('working');
    const [photo, setPhoto] = useState('');
    const [photoBusy, setPhotoBusy] = useState(false);
    const [photoHint, setPhotoHint] = useState(photoMode);
    // 结果出来后状态先不退：一直保留到用户下一次动手输入
    const [lastPhase, setLastPhase] = useState(null);
    const scrollRef = useRef(null);
    const cameraRef = useRef(null);
    const albumRef = useRef(null);

    useEffect(() => {
        if (!active)
            return;
        setText('');
        setBusy(false);
        setParsed(null);
        setScope('longterm');
        setStatus(null);
        setStatusReady(false);
        setPendingKind('working');
        setPhoto('');
        setPhotoBusy(false);
        setPhotoHint(photoMode);
        setLastPhase(null);
        let alive = true;
        readAiStatus()
            .then((s) => {
            if (!alive)
                return;
            setStatus(s);
            setStatusReady(true);
        })
            .catch(() => {
            if (!alive)
                return;
            setStatus(null);
            setStatusReady(true);
        });
        return () => {
            alive = false;
        };
    }, [active, photoMode]);

    useEffect(() => {
        if (photoMode)
            setPhotoHint(true);
    }, [photoMode]);

    useEffect(() => {
        onBusyChange?.(busy || photoBusy);
    }, [busy, photoBusy, onBusyChange]);

    // 对话只放 sessionStorage：切 Tab 回来还在，关掉页面就没了，不进导出/云端
    useEffect(() => {
        try {
            const persisted = messages.slice(-THREAD_KEEP).map((m) => {
                const { image, ...rest } = m;
                return rest;
            });
            sessionStorage.setItem(THREAD_KEY, JSON.stringify(persisted));
        }
        catch {
            /* 存储不可用时只影响“切回来还在”，不影响对话本身 */
        }
    }, [messages]);

    useEffect(() => {
        const el = scrollRef.current;
        if (el)
            el.scrollTop = el.scrollHeight;
    }, [messages, parsed, busy, photoBusy, photo]);

    const preview = useMemo(() => {
        if (!parsed?.actions?.length)
            return null;
        return previewCoachActions(state, parsed.actions, { scope });
    }, [parsed, scope, state]);

    const hasScope = Boolean(parsed?.actions?.some((a) => a.scope));
    const offline = statusReady && !status;
    const loggedIn = Boolean(status) && status?.loggedIn !== false;
    const pro = Boolean(status?.pro);
    const aiReady = Boolean(status?.enabled);
    const visionReady = Boolean(status?.visionEnabled);
    const photoLimit = status?.photoLimit ?? 0;
    const unlimitedPhotos = photoLimit === -1;
    const photoRemaining = status?.photoRemaining ?? 0;
    const busyAny = busy || photoBusy;
    useEffect(() => {
        if (!busyAny) {
            setWritingStep(0);
            return undefined;
        }
        setWritingStep(0);
        const timer = window.setInterval(() => {
            setWritingStep((step) => (step + 1) % WRITING_DOTS.length);
        }, 420);
        return () => window.clearInterval(timer);
    }, [busyAny]);
    const welcome = variant === 'page' && !messages.length && !parsed && !photo && !busyAny;
    // 四种状态：照片识别=编织，等模型回答=搜索，改计划/记录=处理，其余=待命
    const basePhase = photoBusy ? 'weaving' : busy ? pendingKind : parsed ? 'working' : 'composing';
    const phase = lastPhase ?? basePhase;
    useEffect(() => {
        onPhaseChange?.(phase);
    }, [phase, onPhaseChange]);

    const push = (role, value, extra) => setMessages((cur) => [
        ...cur.slice(-(THREAD_KEEP - 1)),
        { role, text: value, ...(extra || {}) }
    ]);

    /** 用户一动手（打字、拍照、发下一句）就回待命 */
    const clearLastPhase = () => setLastPhase(null);

    /** 结果已经出来，但状态先不退，等用户下一次输入再清 */
    const keepPhase = (value) => setLastPhase(value);

    const showLocal = (local) => {
        // 动作自己带了范围就按它的（用户说了「这周」），否则默认长期
        const initial = local.actions.find((a) => a.scope)?.scope ?? 'longterm';
        setScope(initial);
        setParsed(local);
    };

    /** 本地能确定下来的：先训练/体重/改计划，再饮食。返回 action 或一句 clarify */
    const tryLocal = (raw) => {
        const cmd = parseCommand(raw, state);
        if (cmd.ok && cmd.actions?.length)
            return { parsed: cmd };
        const meal = parseMeal(raw);
        if (meal?.actions?.length)
            return { parsed: meal };
        if (cmd.ok && cmd.clarify)
            return { clarify: cmd.clarify };
        return null;
    };

    /**
     * 模型调了 log_* 工具：记录类的细节仍由本机解析器拆，模型只负责判断"这是在记录"。
     * 本机拆不出来就退回一句反问，不硬写。
     */
    const handleLogTools = (conv, raw) => {
        if (conv.logs.includes('log_meal')) {
            const meal = parseMeal(raw);
            if (meal?.actions?.length) {
                showLocal(meal);
                return true;
            }
            push('assistant', '吃了什么、大概多少？说细一点，比如「一碗米饭、两个包子」。');
            return true;
        }
        if (conv.logs.includes('log_measure')) {
            const cmd = parseCommand(raw, state);
            if (cmd.ok && cmd.actions?.length) {
                showLocal(cmd);
                return true;
            }
            push('assistant', '体重或腰围是多少？比如「今天体重 72.3」。');
            return true;
        }
        if (conv.logs.includes('log_activity')) {
            const cmd = parseCommand(raw, state);
            if (cmd.ok && cmd.actions?.length) {
                showLocal(cmd);
                return true;
            }
            // 「昨天深蹲了」这类本机认不出的，用工具带的 note 再拆一次动作和部位
            const note = conv.notes[0] || raw;
            const areas = bodyPartsOf(note);
            const exIds = exercisesOf(note);
            if (areas.length || exIds.length) {
                showLocal({
                    ok: true,
                    actions: [{
                        kind: 'activity',
                        date: dateFromText(note, todayIso()),
                        areas,
                        exIds,
                        minutes: 0,
                        feel: null,
                        name: areas.join('、') || note.slice(0, 20),
                        activityKind: 'other'
                    }]
                });
                return true;
            }
            push('assistant', '练了哪些动作、大概多久？说一句我就记。');
            return true;
        }
        return false;
    };

    const pickPhoto = async (file) => {
        if (!file)
            return;
        clearLastPhase();
        try {
            const dataUrl = await compressMealPhoto(file);
            setPhoto(dataUrl);
            setPhotoHint(false);
            setParsed(null);
        }
        catch (e) {
            push('notice', e?.message || '这张图打不开，换一张试试');
        }
    };

    /** 先看额度再开相机；没登录/没 Pro/次数用完都在这里挡，别让用户白拍 */
    const openPhotoPicker = (kind) => {
        if (busyAny)
            return;
        clearLastPhase();
        if (!statusReady) {
            push('notice', '正在读拍照额度，稍等一下再试。');
            return;
        }
        if (offline) {
            push('notice', '连不上后端，拍照暂时用不了；先手动记这一餐。');
            return;
        }
        if (!loggedIn) {
            push('notice', '登录后才能拍照估算；现在可以先手动记一餐。');
            return;
        }
        if (!pro) {
            push('notice', '拍照估热量是 Pro 权益：升级后可用；手动记一餐仍然免费。');
            return;
        }
        if (!visionReady) {
            push('notice', '拍照估算还没配置，先手动记这一餐。');
            return;
        }
        if (photoLimit === 0) {
            push('notice', '拍照估算暂时没开放，先手动记这一餐。');
            return;
        }
        if (!unlimitedPhotos && photoRemaining <= 0) {
            push('notice', '今天的拍照次数用完了，明天再来；手动记一餐不受影响。');
            return;
        }
        if (kind === 'camera')
            cameraRef.current?.click();
        else
            albumRef.current?.click();
    };

    const sendPhoto = async (note) => {
        const rawNote = String(note ?? '').trim();
        if (!photo || busyAny)
            return;
        if (!statusReady) {
            push('notice', '正在读拍照额度，稍等一下再试。');
            return;
        }
        if (offline) {
            push('notice', '连不上后端，拍照暂时用不了；先手动记这一餐。');
            return;
        }
        if (!loggedIn) {
            push('notice', '登录后才能拍照估算；现在可以先手动记一餐。');
            return;
        }
        if (!pro) {
            push('notice', '拍照估热量是 Pro 权益：升级后可用；手动记一餐仍然免费。');
            return;
        }
        if (!visionReady) {
            push('notice', '拍照估算还没配置，先手动记这一餐。');
            return;
        }
        if (photoLimit === 0) {
            push('notice', '拍照估算暂时没开放，先手动记这一餐。');
            return;
        }
        if (!unlimitedPhotos && photoRemaining <= 0) {
            push('notice', '今天的拍照次数用完了，明天再来；手动记一餐不受影响。');
            return;
        }

        clearLastPhase();
        const image = photo;
        setText('');
        setPhoto('');
        setPhotoHint(false);
        setParsed(null);
        push('user', rawNote || '拍照估热量', { image });
        setPhotoBusy(true);
        try {
            const res = await recognizeMeal(image, rawNote);
            const meal = res?.meal;
            if (!meal?.items?.length) {
                push('assistant', meal?.question || '这张图没看清，换一张光线更好的、把餐盘拍全。');
                return;
            }
            const [kcalLow, kcalHigh] = mealRange(meal);
            push('assistant', `看照片大概是 ${meal.dish || '这一餐'}，约 ${kcalLow}–${kcalHigh} kcal。份量不对可以直接改克数，再记进饮食。`, { meal });
            if (res?.photoRemaining != null)
                setStatus((s) => (s ? { ...s, photoRemaining: res.photoRemaining } : s));
        }
        catch (e) {
            push('notice', photoErrorText(e));
            if (e?.status === 429)
                setStatus((s) => (s ? { ...s, photoRemaining: 0 } : s));
        }
        finally {
            setPhotoBusy(false);
            // 卡片已经出来，编织中先不退，等用户下一次输入
            keepPhase('weaving');
        }
    };

    const send = async (value) => {
        // 输入框里有照片就先走拍照识别；说明文字当补充说明，不丢
        if (photo) {
            await sendPhoto(String(value ?? text));
            return;
        }
        const raw = String(value ?? text).trim();
        if (!raw || busyAny)
            return;
        setPainPick(false);
        // 先记下这轮之前的历史：当前这句会作为 text 单独发，不要在 history 里重复一遍
        const history = historyOf(messages);
        clearLastPhase();
        setText('');
        setParsed(null);
        setPhotoHint(false);
        push('user', raw);

        const question = looksLikeQuestion(raw);
        // 模型有时会把问句落成改动：真出了预览就按“处理中”收尾
        let producedActions = false;
        const kind = question ? 'searching' : 'working';
        setPendingKind(kind);

        // 0. 完全明确的命令（「以后不要有氧」「周三改成背」「今天体重 72.3」等）不花 token，
        //    直接本地预览；只收很窄的句式，问句和模糊说法不在这里抢答。
        if (isExplicitCommand(raw)) {
            const local = tryLocal(raw);
            if (local?.parsed) {
                showLocal(local.parsed);
                return;
            }
        }

        // 1. 其余交给模型自己选工具：改计划、记录、回答都走同一条调用。
        //    工具结果只当「意图 + 参数」，前端校验后才进预览，模型不直接写状态。
        const canRoute = statusReady && !offline && pro && aiReady;
        if (canRoute) {
            setBusy(true);
            try {
                const res = await routeTools(state, raw, history);
                if (res?.remaining != null)
                    setStatus((s) => (s ? { ...s, remaining: res.remaining } : s));
                const calls = Array.isArray(res?.calls) ? res.calls : [];
                const reply = String(res?.reply ?? '').trim();
                const prefix = redFlagOf(raw) ? '⚠ 你描述的这些情况需要先排除红旗：先停止训练，必要时就医。\n\n' : '';

                if (calls.length) {
                    const conv = actionsFromToolCalls(calls);
                    const onlyLogs = !conv.actions.length && conv.logs.length > 0;
                    // 兜底：问句里就算模型误判成记录，也不能真写一笔
                    if (onlyLogs && question) {
                        push('assistant', reply || '这句更像是在问，不像要记录；想记下来就直说「记一下……」。');
                        return;
                    }
                    if (conv.actions.length) {
                        producedActions = true;
                        showLocal({ ok: true, actions: conv.actions });
                        return;
                    }
                    if (conv.logs.length && handleLogTools(conv, raw))
                        return;
                    push('assistant', conv.asks[0] || reply || '这句我还拆不成可执行的改动。按天说，比如「周三改成背和肩」「以后周一休息」。');
                    return;
                }

                // 没有工具调用：模型判断这是一句问答
                push('assistant', `${prefix}${reply || '没有拿到回答'}`);
                return;
            }
            catch (e) {
                push('notice', aiErrorText(e));
                const local = !question ? tryLocal(raw) : null;
                if (local?.parsed) {
                    producedActions = true;
                    showLocal(local.parsed);
                }
                return;
            }
            finally {
                setBusy(false);
                // 回答/预览已经出来，状态先不退，等用户下一次输入
                const phaseValue = producedActions ? 'working' : kind;
                keepPhase(phaseValue);
            }
        }

        // 3. 模型不可用时的本机兜底：问题绝不当成记录，命令照常可用
        if (!statusReady) {
            const local = !question ? tryLocal(raw) : null;
            if (local?.parsed) {
                showLocal(local.parsed);
                return;
            }
            push('notice', '正在连后端，稍等一下再问；改计划、记训练这些本机命令现在就能用。');
            return;
        }
        if (question) {
            push('notice', offline
                ? '连不上后端，问答暂时用不了；改计划、记训练、记体重这些本机命令仍然可用。'
                : !pro
                    ? 'AI 问答是 Pro 权益。改计划、记训练、记体重这些本机命令现在就能用。'
                    : '服务端还没配置模型。本机命令仍然可用；配置好后再问。');
            return;
        }
        const local = tryLocal(raw);
        if (local?.parsed) {
            showLocal(local.parsed);
            return;
        }
        if (local?.clarify) {
            push('assistant', local.clarify);
            return;
        }
        push('notice', offline
            ? '连不上后端，这句话我没法判断；改计划、记训练、记体重这些本机命令仍然可用。'
            : !pro
                ? '这句话需要模型判断；问答是 Pro 权益，本机命令免费。'
                : '服务端还没配置模型。本机命令仍然可用；配置好后再问。');
    };

    const apply = () => {
        if (!parsed?.actions?.length)
            return;
        const label = preview?.label ?? '调整计划';
        onApply(applyCoachActions(state, parsed.actions, { scope }), label);
        setParsed(null);
        setText('');
        setScope('longterm');
        push('assistant', `已改：${label}。可以继续下一句。`);
        // 改完先别急着回待命，处理中保留到用户下一次输入
        keepPhase('working');
    };

    /** 结果卡点了「记入这一餐」：写一条带备注的饮食记录，撤销条由 App 统一给 */
    const logPhotoMeal = (entry) => {
        if (!onApply)
            return;
        const action = {
            kind: 'meal',
            date: todayIso(),
            slot: entry.slot,
            items: [{
                name: entry.name,
                kcal: entry.kcal,
                proteinG: entry.proteinG,
                carbsG: entry.carbsG,
                fatG: entry.fatG,
                note: entry.note
            }]
        };
        onApply(applyCoachActions(state, [action], { scope: 'week' }), `记一餐：${entry.name}`);
    };

    return (<div className="coach-sheet">
      <div className="coach-status">
        {pro ? (<span className={`coach-badge${status?.enabled ? ' on' : ''}`}>PRO</span>) : (<span className="coach-badge">FREE</span>)}
        {!statusReady ? <span className="coach-status-text">正在连后端…</span> : null}
        {offline ? <span className="coach-status-text">连不上后端；本机命令可用</span> : null}
        {!offline && !pro ? <span className="coach-status-text">问答需要 Pro；本机命令免费</span> : null}
        {pro && !status?.enabled ? <span className="coach-status-text">服务端未配置模型</span> : null}
        {photoHint && statusReady && !offline && pro && visionReady ? (<span className="coach-status-text">{photoLimit === 0 ? '拍照暂时没开放' : `拍照：${quotaNotice(photoRemaining, unlimitedPhotos)}`}</span>) : null}
        {photoHint && statusReady && !offline && pro && !visionReady ? (<span className="coach-status-text">拍照估算未配置</span>) : null}
        {photoHint && statusReady && !offline && status?.loggedIn === false ? (<button type="button" className="coach-status-link" onClick={() => onGo?.('#/login')}>登录后拍照估热量 ›</button>) : null}
        {photoHint && statusReady && !offline && loggedIn && !pro ? (<button type="button" className="coach-status-link" onClick={() => onGo?.('#/settings/account')}>拍照是 Pro 权益，去升级 ›</button>) : null}
        <button type="button" className="coach-more" onClick={() => onGo?.('#/settings/coach')}>能做什么 ›</button>
      </div>

      <div className="coach-scroll" aria-live="polite" ref={scrollRef}>
        {welcome ? (<div className="coach-welcome">
          <div className="coach-welcome-chips">
            {CHIPS.map((c) => (<button type="button" key={c.text} disabled={busyAny} onClick={() => void send(c.text)}>
              {c.text}
            </button>))}
            <button type="button" className="pain" aria-expanded={painPick} disabled={busyAny} onClick={() => setPainPick((v) => !v)}>
              部位疼痛
            </button>
            <button type="button" className="photo" disabled={busyAny} onClick={() => openPhotoPicker('camera')}>
              <Camera size={13} aria-hidden="true"/>
              拍照识别热量
            </button>
          </div>
          {painPick ? (<div className="coach-pain-pick" role="group" aria-label="哪个部位疼痛">
              <span className="coach-pain-ask">哪里疼？</span>
              {PAIN_AREAS.map((p) => (<button type="button" key={p.key} disabled={busyAny} onClick={() => {
                    setPainPick(false);
                    void send(p.text);
                }}>
                {p.label}
              </button>))}
            </div>) : null}
        </div>) : null}

        {messages.length ? (<div className="coach-thread">
          {messages.map((m, i) => {
            if (m.meal) {
                return (<div className="coach-meal-turn" key={`meal-${i}`}>
              {m.text ? (<div className="coach-msg assistant">
                <CoachText text={m.text}/>
              </div>) : null}
              <CoachMealCard meal={m.meal} initialLogged={Boolean(m.logged)} onLog={(entry) => {
                    logPhotoMeal(entry);
                    setMessages((cur) => cur.map((x, j) => (j === i ? { ...x, logged: true } : x)));
                }}/>
            </div>);
            }
            // 用户发的照片单独成一张图，不再套深色气泡，省得出现黑边
            if (m.role === 'user' && m.image) {
                return (<div className="coach-photo-turn" key={`${m.role}-${i}`}>
              <img className="coach-photo-turn-img" src={m.image} alt="这一餐的照片"/>
              {m.text ? <span className="coach-photo-turn-text">{m.text}</span> : null}
            </div>);
            }
            return (<div className={`coach-msg ${m.role}`} key={`${m.role}-${i}`}>
              <CoachText text={m.text}/>
            </div>);
        })}
        </div>) : null}

        {busyAny ? (<div
          className="coach-msg assistant coach-writing"
          role="status"
          aria-label={photoBusy ? '教练正在识别照片' : '教练正在整理回答'}>
          <span className="coach-writing-label">{photoBusy ? '教练正在识别' : '教练正在整理'}</span>
          <span className="coach-writing-dots" aria-hidden="true">{WRITING_DOTS[writingStep]}</span>
        </div>) : null}

        {parsed && preview ? (<div className="coach-preview">
          <div className="coach-preview-head">
            <b>{preview.label}</b>
            <span>{preview.changed ? '确认后落地' : '不会产生变化'}</span>
          </div>
          {preview.lines.length ? (<ul className="coach-lines">
            {preview.lines.map((line, i) => (<li key={i}>{line}</li>))}
          </ul>) : null}
          {preview.warnings.map((w, i) => (<p className="coach-warn" key={i}>
            <ShieldAlert size={14} aria-hidden="true"/>
            {w}
          </p>))}
          {hasScope ? (<div className="coach-scope" role="group" aria-label="改动范围">
            {['week', 'longterm'].map((s) => (<button type="button" key={s} className={scope === s ? 'on' : ''} aria-pressed={scope === s} onClick={() => setScope(s)}>
              {scopeLabel(s)}
            </button>))}
          </div>) : null}
          <div className="coach-actions">
            <button type="button" className="coach-cancel" onClick={() => {
                setParsed(null);
                clearLastPhase();
            }}>取消</button>
            <button type="button" className="coach-apply" disabled={!preview.changed} onClick={apply}>
              确认{hasScope ? `，${scopeLabel(scope)}` : ''}
            </button>
          </div>
        </div>) : null}
      </div>

      <div className="coach-compose">
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => {
            const f = e.target.files?.[0];
            if (f)
                void pickPhoto(f);
            e.target.value = '';
        }}/>
        <input ref={albumRef} type="file" accept="image/*" className="sr-only" onChange={(e) => {
            const f = e.target.files?.[0];
            if (f)
                void pickPhoto(f);
            e.target.value = '';
        }}/>

        {photo ? (<div className="coach-photo-preview">
          <img src={photo} alt="待发送的这一餐照片"/>
          <div className="coach-photo-copy">
            <b>照片待发送</b>
            <small>可以加一句说明，比如「这碗是 500ml」</small>
          </div>
          <button type="button" className="coach-photo-remove" aria-label="移除照片" disabled={photoBusy} onClick={() => setPhoto('')}>
            <X size={14}/>
          </button>
        </div>) : photoHint ? (<p className="coach-photo-hint">
          <Camera size={13} aria-hidden="true"/>
          先拍一张这一餐，我来估热量和营养。
        </p>) : null}

        {quickAsks.length > 0 ? (
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '0 1px 2px' }} aria-label="根据今日状态推荐的提问">
            {quickAsks.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onPickQuick?.(q)}
                style={{
                  flex: 'none',
                  border: '1px solid #e6dcc7',
                  background: '#fffdf8',
                  color: '#234739',
                  borderRadius: 999,
                  padding: '6px 12px',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                {q}
              </button>
            ))}
          </div>
        ) : null}

        <div className={`coach-input${photoHint && !photo ? ' photo-armed' : ''}`}>
          <button type="button" className="coach-photo-btn" aria-label="拍照估热量" disabled={busyAny} onClick={() => openPhotoPicker('camera')}>
            <Camera size={17}/>
          </button>
          <button type="button" className="coach-photo-btn" aria-label="从相册选一餐" disabled={busyAny} onClick={() => openPhotoPicker('album')}>
            <ImagePlus size={17}/>
          </button>
          <textarea
            value={text}
            onChange={(e) => {
                setText(e.target.value);
                clearLastPhase();
            }}
            onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter')
                    void send();
            }}
            rows={2}
            placeholder={photo ? '加一句说明（可选）…' : variant === 'page' ? '给 AI 教练说点什么…' : '比如：以后不要有氧 / 周三改成背 / 记今天练了肩和腹 / 记今天跑步 40 分钟'}
            aria-label="跟 AI 教练说一句"/>
          <button type="button" className="coach-send" disabled={busyAny || (!text.trim() && !photo)} onClick={() => void send()} aria-label="发送">
            <ArrowUp size={17}/>
          </button>
        </div>
      </div>

      <p className="coach-foot">
        <Sparkles size={13} aria-hidden="true"/>
        AI 回答是参考，不是诊断；热量是估算，持续疼痛请就医。
      </p>
    </div>);
}
