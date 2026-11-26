const cx = (...parts) => parts.filter(Boolean).join(' ');

/**
 * 组件原语：只包一层现有 CSS 类，不改视觉。
 * 新代码优先用这些组件；页面里不再重复写按钮、卡片、提示条的类名组合。
 */
export function Button({ variant, size, className, ...rest }) {
    return <button className={cx('btn', variant, size === 'sm' && 'sm', className)} {...rest}/>;
}

export function Card({ as: Tag = 'div', tight = false, className, ...rest }) {
    return <Tag className={cx('card', tight && 'tight', className)} {...rest}/>;
}

export function Chip({ tone, className, ...rest }) {
    return <span className={cx('tag', tone, className)} {...rest}/>;
}

export function Notice({ tone, className, ...rest }) {
    return <div className={cx('notice', tone, className)} {...rest}/>;
}

export function Field({ label, hint, children, className }) {
    return (<div className={cx('field', className)}>
      {label ? <label>{label}</label> : null}
      {children}
      {hint ? <div className="field-hint">{hint}</div> : null}
    </div>);
}

export function SectionHeader({ title, desc, action, className }) {
    return (<div className={cx('section-heading', className)}>
      <div>
        <h2>{title}</h2>
        {desc ? <p>{desc}</p> : null}
      </div>
      {action}
    </div>);
}

export function EmptyState({ icon, title, desc, action, className }) {
    return (<div className={cx('ui-empty', className)}>
      {icon ? <div className="ui-empty-icon" aria-hidden="true">{icon}</div> : null}
      <b>{title}</b>
      {desc ? <p>{desc}</p> : null}
      {action}
    </div>);
}

/**
 * 分页：页码从 1 开始，只有一页时不渲染。
 * variant="admin" 复用后台现有的 admin-pager / admin-btn 样式。
 * numbers 为真时额外给出可点的页码，仍然保留「第 X / Y 页」。
 */
export function Pager({ total, page, pageSize, onPage, variant = 'warm', busy = false, label = '分页', numbers = false }) {
    const pages = Math.max(1, Math.ceil(total / pageSize));
    if (pages <= 1)
        return null;
    const isAdmin = variant === 'admin';
    const root = isAdmin ? 'admin-pager' : 'pager';
    const btn = isAdmin ? 'admin-btn' : 'pager-btn';
    const info = isAdmin ? 'admin-faint' : 'pager-info';
    return (<nav className={root} aria-label={label}>
      <button type="button" className={btn} disabled={busy || page <= 1} onClick={() => onPage(page - 1)}>
        上一页
      </button>
      {numbers ? (<div className="pager-nums">
          {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (<button
            key={n}
            type="button"
            className={`${btn} pager-num${n === page ? ' on' : ''}`}
            aria-current={n === page ? 'page' : undefined}
            aria-label={`第 ${n} 页`}
            disabled={busy}
            onClick={() => onPage(n)}
          >
            {n}
          </button>))}
        </div>) : null}
      <span className={info} aria-live="polite">第 {page} / {pages} 页</span>
      <button type="button" className={btn} disabled={busy || page >= pages} onClick={() => onPage(page + 1)}>
        下一页
      </button>
    </nav>);
}
