package com.fitplan.service;

import com.fitplan.config.ApiException;

/**
 * 口令规则只在一个地方：登录放行历史/初始口令，注册和改密必须满足强度要求。
 * 初始口令可以是 123456 这种短口令，但改密时不允许继续用它。
 */
public final class PasswordPolicy {

    public static final int MIN = 8;
    public static final int MAX = 64;

    private PasswordPolicy() {
    }

    /** 登录只要求非空：历史口令、初始化口令都可能是短口令，交给散列比对判断 */
    public static String forLogin(String raw) {
        if (raw == null || raw.isEmpty()) {
            throw new ApiException(400, "要填密码。");
        }
        if (raw.length() > MAX) {
            throw new ApiException(400, "密码太长了。");
        }
        return raw;
    }

    /** 注册和改密：8–64 位，不能全是数字。两条规则写在同一句里，报错一次就把话说全 */
    public static String forNew(String raw, String label) {
        if (raw == null || raw.isEmpty()) {
            throw new ApiException(400, "要填" + label + "。");
        }
        if (raw.length() < MIN || raw.length() > MAX) {
            throw new ApiException(400, rule(label));
        }
        if (raw.chars().allMatch(Character::isDigit)) {
            throw new ApiException(400, rule(label));
        }
        return raw;
    }

    /** 前端也照这句显示规则，前后端说的必须是同一套 */
    public static String rule(String label) {
        return label + "要 " + MIN + "–" + MAX + " 位，不能全是数字。";
    }
}
