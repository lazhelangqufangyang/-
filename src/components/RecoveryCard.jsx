import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { AREA_OPTIONS } from '../engine/areas.js';
import { READINESS_FIELDS } from '../engine/recovery.js';
import './recovery.css';

const READY_ICONS = { sleep: '😴', soreness: '💪', fatigue: '🔋' };

function optionLabel(field, value) {
    return field.options.find((opt) => opt.value === value)?.label ?? '';
}

function rpeText(rpe) {
    const n = Math.round(Number(rpe) * 10) / 10;
    return Number.isFinite(n) ? String(n) : null;
}

/** 卡片只留一行结构化摘要：昨日练了什么、多少组、强度多少 */
function yesterdayLine(y) {
    if (!y)
        return '昨日：没有训练记录';
    const parts = [];
    if (y.sets > 0) {
        if (y.areas?.length)
            parts.push(y.areas.slice(0, 2).join('/'));
        parts.push(`${y.sets}组`);
        if (y.rpe != null)
            parts.push(`RPE ${rpeText(y.rpe)}`);
    }
    for (const item of (y.activities ?? []).slice(0, 1)) {
        const mins = Math.round(Number(item.minutes) || 0);
        if (mins > 0)
            parts.push(`${item.name} ${mins}分钟`);
    }
    return parts.length ? `昨日：${parts.join(' · ')}` : '昨日：没有训练记录';
}

function titleOf(day) {
    if (!day)
        return '';
    const tail = day.status === 'rest-day'
        ? '是休息日'
        : day.status === 'reduce'
            ? '建议减量'
            : day.status === 'rest'
                ? '建议休息'
                : day.status === 'watch'
                    ? '先看状态'
                    : day.known === false
                        ? '还没排计划'
                        : '可以按计划练';
    return `${day.rel}${day.weekday ? `（${day.weekday}）` : ''}${tail}`;
}

/**
 * 运动页最上面的恢复建议：跨天看负荷，补记到日历里的运动也按日期算进来。
 * 正常时是一条中性的轻卡；要减量或休息时只换边框和状态色，不整块变重。
 * 长解释收进「看依据」，卡片上只留标题、一行摘要、三天分段和今早状态胶囊。
 */
export default function RecoveryCard({ advice, onSaveReadiness, onApply }) {
    const [open, setOpen] = useState(false);
    const [selectedDate, setSelectedDate] = useState(advice.headline.date);
    const todayReadiness = advice.todayReadiness;
    const headlineDay = advice.days.find((day) => day.date === advice.headline.date) ?? advice.days[0];
    const activeDay = advice.days.find((day) => day.date === selectedDate) ?? headlineDay;

    useEffect(() => {
        setSelectedDate(advice.headline.date);
    }, [advice.headline.date]);

    const summary = yesterdayLine(advice.yesterday);

    return (<section className={`recovery-card is-${activeDay?.status ?? advice.headline.tone}`} aria-label="恢复建议">
      <div className="rc-head">
        <h3 className="rc-headline">{titleOf(activeDay)}</h3>
        <button type="button" className={`rc-basis-toggle${open ? ' is-open' : ''}`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          看依据<ChevronRight size={14} strokeWidth={2.2} aria-hidden="true"/>
        </button>
      </div>

      <p className="rc-summary">{summary}</p>

      <div className="rc-segment" role="tablist" aria-label="未来三天恢复建议">
        {advice.days.map((day) => (<button
          key={day.date}
          type="button"
          role="tab"
          aria-selected={day.date === selectedDate}
          className={`rc-seg is-${day.status}${day.date === selectedDate ? ' on' : ''}`}
          onClick={() => setSelectedDate(day.date)}
        >
          <span className="rc-seg-rel">{day.rel}</span>
          <span className="rc-seg-label">{day.label}</span>
        </button>))}
      </div>

      <div className="rc-readiness" aria-label="今早状态">
        {READINESS_FIELDS.slice(0, 3).map((field) => {
            const value = todayReadiness.values?.[field.key];
            const label = value == null ? '未填' : optionLabel(field, value);
            return (<button
              key={field.key}
              type="button"
              className={`rc-ready-pill${value == null ? ' is-empty' : ''}`}
              onClick={() => setOpen(true)}
              aria-label={`${field.label}：${label}，补充今早状态`}
            >
              <span className="rc-ready-emoji" aria-hidden="true">{READY_ICONS[field.key]}</span>
              <span className="rc-ready-label">{field.label}</span>
              <b>{label}</b>
            </button>);
        })}
      </div>

      {open ? (<div className="rc-detail">
          <p className="rc-detail-text">{activeDay?.detail}</p>
          {activeDay?.reasons?.length ? (<ul className="rc-reasons">
              {activeDay.reasons.map((reason, i) => (<li key={i}>{reason}</li>))}
            </ul>) : null}
          {activeDay?.awaitingReadiness && activeDay.rel === '今天' ? (<p className="rc-note">填一下今早状态，建议会更准。</p>) : null}
          {activeDay?.rel === '明天' ? (<p className="rc-note">明早补充睡眠、酸痛、疲劳、压力后，这里会重新确认。</p>) : null}
          {activeDay?.provisional && activeDay.status !== 'rest-day' ? (<p className="rc-note">后天的建议是预判，到那天早上会按状态重算。</p>) : null}
          {activeDay?.applyKind && onApply ? (<button type="button" className="rc-apply" onClick={() => onApply(activeDay.date, activeDay.applyKind)}>
              {activeDay.applyKind === 'reduce' ? '采用减量：每个动作少 1 组' : '这天改成休息日'}
            </button>) : null}
          {activeDay?.applied ? (<div className="rc-applied">已按建议减量</div>) : null}

          <div className="rc-check">
            <div className="rc-check-title">今早状态（可只填知道的）</div>
            {READINESS_FIELDS.map((field) => (<div className="rc-check-row" key={field.key}>
                <span>{field.label}</span>
                <div className="rc-options">
                  {field.options.map((opt) => {
                        const active = todayReadiness.values?.[field.key] === opt.value;
                        return (<button
                          key={opt.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onSaveReadiness?.({
                              [field.key]: active ? null : opt.value,
                              ...(field.key === 'soreness' && active ? { sorenessAreas: [] } : {}),
                              ...(field.key === 'soreness' && opt.value === 3 ? { sorenessAreas: [] } : {})
                          })}>
                          {opt.label}
                        </button>);
                    })}
                </div>
              </div>))}
            {todayReadiness.values?.soreness && todayReadiness.values.soreness < 3 ? (<div className="rc-check-row rc-sore-areas">
                <span>酸痛部位</span>
                <div className="rc-options">
                  {AREA_OPTIONS.map((area) => {
                        const active = (todayReadiness.areas ?? []).includes(area);
                        const next = active
                            ? (todayReadiness.areas ?? []).filter((x) => x !== area)
                            : [...(todayReadiness.areas ?? []), area];
                        return (<button key={area} type="button" aria-pressed={active} onClick={() => onSaveReadiness?.({ sorenessAreas: next })}>
                      {area}
                    </button>);
                    })}
                </div>
              </div>) : null}
          </div>
          <p className="rc-footnote">补记到日历某天的运动，会按那一天计入恢复建议。</p>
        </div>) : null}
    </section>);
}
