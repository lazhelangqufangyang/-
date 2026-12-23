import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Sparkles } from 'lucide-react';
import CoachConsole from '../components/CoachConsole.jsx';
import CoachOrb, { ORB_LABELS } from '../components/CoachOrb.jsx';
import { clearPendingAsk, clearPendingPhoto, peekPendingAsk, peekPendingPhoto } from '../coach/pendingAsk.js';
import '../coach/coach.css';

/** 「教练」Tab：整页版，和训练页弹层共用同一套命令、预览和额度 */
export default function CoachPage({ state, onApply, onGo, ask = '' }) {
    // 饮食页的悬浮钮把问题放在模块变量里带过来（哈希里的查询会被路由抹掉）。
    // 这里只读不删：StrictMode 会把 render 跑两遍，第一遍删了第二遍就取不到了。
    const initialText = useMemo(() => peekPendingAsk() || ask, [ask]);
    // 饮食页「拍照估热量」带过来的意图：到了教练页把相机入口亮出来，不自动开
    const photoMode = useMemo(() => peekPendingPhoto(), []);
    // 粒子球常驻在最上方，对话在它下面滚动
    const [phase, setPhase] = useState('composing');
    useEffect(() => {
        clearPendingAsk();
        clearPendingPhoto();
        try {
            sessionStorage.removeItem('fitplan.ask');
        }
        catch {
            /* 存储不可用时没有可清的东西 */
        }
    }, []);
    return (<div className="coach-page">
      <header className="coach-page-head">
        <div className="coach-page-title">
          <span className="coach-page-avatar" aria-hidden="true"><Sparkles size={17}/></span>
          <div>
            <b>AI 教练</b>
            <small>改计划、记一笔、问动作、拍一餐</small>
          </div>
        </div>
        <button type="button" className="coach-page-more" onClick={() => onGo('#/settings/coach')}>
          能力
          <ArrowUpRight size={14}/>
        </button>
      </header>

      <div className="coach-orb-stage">
        <CoachOrb state={phase} size={64}/>
        <span className={`coach-orb-state${phase === 'composing' ? '' : ' active'}`} role="status" aria-live="polite">
          {ORB_LABELS[phase]}
        </span>
      </div>

      <main className="coach-page-main">
        <CoachConsole active variant="page" state={state} onApply={onApply} onGo={onGo} initialText={initialText} photoMode={photoMode} onPhaseChange={setPhase}/>
      </main>
    </div>);
}
