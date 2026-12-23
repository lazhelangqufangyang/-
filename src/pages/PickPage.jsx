import { useMemo, useRef, useState } from 'react';
import { Dumbbell } from 'lucide-react';
import { BROWSE_AREAS, EXERCISES, fitsEquipment } from '../engine/exercises.js';
import { exerciseImage } from '../engine/exercise-images.js';
import { isHomeMode } from '../engine/load.js';
import { Button, Pager } from '../components/ui.jsx';
/** 动作选择每页条数，跟动作库一致 */
const PAGE_SIZE = 8;
function ExerciseThumb({ id }) {
    const image = exerciseImage(id);
    return (<span className="mv-thumb" aria-hidden="true">
      <Dumbbell size={17} strokeWidth={1.8}/>
      {image ? (<img src={image} alt="" loading="lazy" decoding="async" onError={(e) => {
            e.currentTarget.style.display = 'none';
        }}/>) : null}
    </span>);
}
/** 给今天挑动作的一屏：点一下就是选上，再点一下撤掉，重量与组数不在这里定 */
export default function PickPage({ profile, picked, favorites, onToggle, onDone, title = '加动作', doneLabel = '返回开始训练', extra = null }) {
    const [query, setQuery] = useState('');
    const [part, setPart] = useState('all');
    const [page, setPage] = useState(1);
    const listRef = useRef(null);
    const home = isHomeMode(profile);
    const keyword = query.trim();
    const searching = keyword !== '';
    const tabs = useMemo(() => {
        const base = [{ key: 'all', title: '全部' }];
        if (favorites.length)
            base.push({ key: 'fav', title: '收藏' });
        return [...base, ...BROWSE_AREAS.map((a) => ({ key: a.key, title: a.title.replace('训练', '') }))];
    }, [favorites]);
    const list = useMemo(() => {
        const hit = (ex) => !keyword || `${ex.name} ${ex.muscles.join('')} ${ex.equipment.join('')}`.includes(keyword);
        // 搜索时跨部位找，没搜索时按当前部位筛选
        if (searching)
            return EXERCISES.filter(hit);
        if (part === 'fav')
            return EXERCISES.filter((ex) => favorites.includes(ex.id));
        const area = BROWSE_AREAS.find((a) => a.key === part);
        return area ? EXERCISES.filter((ex) => area.test(ex)) : EXERCISES;
    }, [keyword, searching, part, favorites]);
    const pageCount = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    const current = Math.min(page, pageCount);
    const shown = list.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
    const goPage = (next) => {
        setPage(next);
        listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const choosePart = (key) => {
        setPart(key);
        setPage(1);
    };
    const renderRow = (ex) => {
        const usable = fitsEquipment(ex, home);
        const on = picked.includes(ex.id);
        const toggle = () => {
            if (usable)
                onToggle(ex.id);
        };
        return (<div className={`mv-row${on ? ' picked' : ''}${usable ? '' : ' off'}`} key={ex.id} role="button" tabIndex={0} aria-pressed={on} onClick={toggle} onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggle();
                }
            }}>
        <ExerciseThumb id={ex.id}/>
        <div className="mv-main">
          <div className="mv-name">{ex.name}</div>
          <div className="mv-meta">
            {ex.muscles.slice(0, 3).join(' · ')} · {ex.equipment.join('·')}
            {usable ? '' : ` · 需要${ex.equipment.join('或')}，你的条件里没有`}
          </div>
        </div>
        <button className={`mv-add${on ? ' on' : ''}`} aria-pressed={on} disabled={!usable} onClick={(e) => {
                e.stopPropagation();
                toggle();
            }}>
          {on ? '已选' : '＋选上'}
        </button>
      </div>);
    };
    return (<div className="session">
      <div className="head">
        <div className="line">
          <Button variant="ghost" size="sm" onClick={onDone}>
            ‹ {doneLabel}
          </Button>
          <b>{title}</b>
          <span className="spacer"/>
          <span className={`tag${picked.length ? ' accent' : ''}`}>{picked.length ? `已选 ${picked.length} 个` : '还没选'}</span>
        </div>
        <div className="field stack-sm">
          <input type="search" value={query} onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
            }} placeholder="搜动作或肌肉，比如 腿后侧、三角、哑铃" aria-label="搜索动作"/>
        </div>
      </div>

      <div className="body">
        <div className="pick-photo" aria-hidden="true"/>
        {!searching ? (<div className="pick-tabs" role="group" aria-label="动作部位">
            {tabs.map((t) => (<button key={t.key} type="button" className="chip" aria-pressed={part === t.key} onClick={() => choosePart(t.key)}>
                {t.title}
              </button>))}
          </div>) : null}
        <div className="pick-list" ref={listRef}>
          {shown.map(renderRow)}
          {!list.length ? <div className="pick-empty">没找到这个动作，换个词试试。</div> : null}
        </div>
        {list.length > PAGE_SIZE ? (<Pager total={list.length} page={current} pageSize={PAGE_SIZE} onPage={goPage} label="动作选择分页"/>) : null}
        <div className="pick-bottom-space"/>
      </div>

      <div className="pick-foot">
        {extra}
        <button className="btn primary big" onClick={onDone}>
          {doneLabel}{picked.length ? ` · 已选 ${picked.length} 个` : ''}
        </button>
      </div>
    </div>);
}
