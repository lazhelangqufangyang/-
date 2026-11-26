import { useState } from 'react';
import { adminLogin, adminMe } from '../api/admin.js';

/**
 * 管理员登录逻辑：账号密码换管理令牌，成功后把管理员信息交给调用方。
 * 管理端整页和用户登录页的管理员标签共用这一份逻辑。
 */
export default function useAdminLogin(onDone) {
    const [loginName, setLoginName] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const submit = async (e) => {
        e?.preventDefault?.();
        if (busy || !loginName.trim() || !password)
            return;
        setBusy(true);
        setError('');
        try {
            await adminLogin(loginName.trim(), password);
            const me = await adminMe();
            setPassword('');
            onDone?.(me);
        }
        catch (err) {
            setError(err.message);
        }
        finally {
            setBusy(false);
        }
    };
    return { loginName, setLoginName, password, setPassword, error, busy, submit };
}
