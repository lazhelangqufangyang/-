import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

export type HorizontalAccordionItem = {
  key: string;
  label: string;
  content: ReactNode;
  disabled?: boolean;
};

type HorizontalAccordionProps = {
  items: HorizontalAccordionItem[];
  /** 受控：不传则由组件自己记当前项 */
  value?: string;
  defaultValue?: string;
  onChange?: (key: string) => void;
  ariaLabel?: string;
  className?: string;
};

/**
 * 横向标签 + 单块内容展开。
 * - 一次只开一项，点击已展开项保持展开（tab 习惯）
 * - 内容高度用 grid-template-rows 过渡，不写死高度
 * - 移动端标签可横向滚动，内容始终占满宽度
 */
export default function HorizontalAccordion({
  items,
  value,
  defaultValue,
  onChange,
  ariaLabel = '横向展开内容',
  className = '',
}: HorizontalAccordionProps) {
  const baseId = useId().replace(/:/g, '');
  const [inner, setInner] = useState(defaultValue ?? items[0]?.key ?? '');
  const current = value ?? inner;
  const activeKey = items.some((item) => item.key === current)
    ? current
    : items[0]?.key ?? '';
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (!items.length)
    return null;

  const select = (key: string) => {
    if (value === undefined)
      setInner(key);
    onChange?.(key);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(event.key))
      return;
    event.preventDefault();
    const index = Math.max(0, items.findIndex((item) => item.key === activeKey));
    let next = index;
    if (event.key === 'ArrowRight')
      next = (index + 1) % items.length;
    if (event.key === 'ArrowLeft')
      next = (index - 1 + items.length) % items.length;
    if (event.key === 'Home')
      next = 0;
    if (event.key === 'End')
      next = items.length - 1;
    const key = items[next]?.key;
    if (!key)
      return;
    select(key);
    tabRefs.current[next]?.focus();
  };

  return (<div className={`hacc ${className}`.trim()}>
      <div
        className="hacc-tabs"
        role="tablist"
        aria-label={ariaLabel}
        aria-orientation="horizontal"
        onKeyDown={onKeyDown}
      >
        {items.map((item, index) => {
          const selected = item.key === activeKey;
          return (<button
            key={item.key}
            ref={(node) => { tabRefs.current[index] = node; }}
            type="button"
            role="tab"
            id={`${baseId}-tab-${item.key}`}
            aria-controls={`${baseId}-panel-${item.key}`}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            disabled={item.disabled}
            className={`hacc-tab${selected ? ' on' : ''}`}
            onClick={() => select(item.key)}
          >
            {item.label}
          </button>);
        })}
      </div>

      <div className="hacc-panels">
        {items.map((item) => {
          const open = item.key === activeKey;
          return (<div
            key={item.key}
            className="hacc-panel"
            style={{ gridTemplateRows: open ? '1fr' : '0fr' }}
          >
            <div
              id={`${baseId}-panel-${item.key}`}
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-${item.key}`}
              aria-hidden={!open}
              inert={!open || undefined}
              className={`hacc-panel-inner${open ? ' on' : ''}`}
            >
              {item.content}
            </div>
          </div>);
        })}
      </div>
    </div>);
}
