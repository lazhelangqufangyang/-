import { GOAL_OPTIONS } from '../engine/goals.js';
import '../styles/goal-picker.css';

/**
 * 六个目标，可多选，点一下就选中/取消。
 * 第一个选中的是主目标，其余目标的相关部位排在它后面。
 */
export default function GoalPicker({ value, onToggle }) {
    const values = Array.isArray(value) ? value : (value ? [value] : []);
    return (<div className="goal-cards" role="group" aria-label="想练成什么样（可多选）">
      {GOAL_OPTIONS.map((g) => {
        const on = values.includes(g.key);
        return (<button key={g.key} type="button" aria-pressed={on} className={`goal-card${on ? ' on' : ''}`} onClick={() => onToggle(g.key)}>
            <span className="goal-card-body">
              <b>{g.label}</b>
              <small>{g.hint}</small>
            </span>
            <span className="goal-card-mark" aria-hidden="true"/>
          </button>);
      })}
    </div>);
}
