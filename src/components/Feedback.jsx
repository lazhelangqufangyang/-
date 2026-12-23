import { AlertCircle, AlertTriangle, CheckCircle2, Info, Loader2 } from 'lucide-react';
import './feedback.css';

const cx = (...parts) => parts.filter(Boolean).join(' ');

const TONE_ICONS = {
    info: Info,
    success: CheckCircle2,
    warning: AlertTriangle,
    danger: AlertCircle
};

/**
 * 行内状态条：成功 / 提示 / 警告 / 错误 四种语气各配一个图标。
 * 全站反馈统一走这里，不再在页面里各写一套「红条 / 绿条」。
 * tone 不传时为中性信息条，不显示图标。
 */
export function InlineStatus({ tone = 'info', icon, title, children, action, className, live = true }) {
    const Icon = TONE_ICONS[tone];
    return (
      <div className={cx('inline-status', `is-${tone}`, className)} role={live ? 'status' : undefined} aria-live={live ? 'polite' : undefined}>
        {(Icon || icon) ? <span className="inline-status-icon" aria-hidden="true">{icon ?? (Icon ? <Icon size={16} strokeWidth={2}/> : null)}</span> : null}
        <span className="inline-status-body">
          {title ? <b>{title}</b> : null}
          {children ? <span>{children}</span> : null}
        </span>
        {action ? <span className="inline-status-action">{action}</span> : null}
      </div>
    );
}

/** 行内加载指示：跟按钮、弹层里的「处理中…」配套 */
export function Spinner({ size = 16, className = '', label = '处理中' }) {
    return (<Loader2
      className={cx('fspin', className)}
      style={{ width: size, height: size }}
      aria-hidden="true"
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
    />);
}

/** 占位骨架：给异步加载用，尺寸和最终卡片保持一致，避免页面跳一下 */
export function Skeleton({ lines = 3, className = '' }) {
    return (<div className={cx('skeleton', className)} aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => <span key={i} className="skeleton-line" style={{ width: i === lines - 1 ? '62%' : '100%' }}/>)}
    </div>);
}
