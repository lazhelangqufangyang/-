import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/**
 * 带「显示 / 隐藏密码」的眼睛按钮。
 * 外壳布局交给调用方（登录框、设置页、管理端各有一套），这里只负责定位容器和右侧按钮。
 */
export default function PasswordInput({
    value,
    onChange,
    placeholder,
    ariaLabel,
    autoComplete,
    className = '',
    ...rest
}) {
    const [shown, setShown] = useState(false);
    return (<span className={`pw-wrap${className ? ` ${className}` : ''}`}>
      <input type={shown ? 'text' : 'password'} value={value} onChange={onChange} placeholder={placeholder} aria-label={ariaLabel} autoComplete={autoComplete} {...rest}/>
      <button type="button" className="pw-eye" onClick={() => setShown((v) => !v)} aria-label={shown ? '隐藏密码' : '显示密码'} aria-pressed={shown} title={shown ? '隐藏密码' : '显示密码'}>
        {shown ? <EyeOff size={16} strokeWidth={1.8}/> : <Eye size={16} strokeWidth={1.8}/>}
      </button>
    </span>);
}
