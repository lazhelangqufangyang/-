package com.fitplan.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.fitplan.config.ApiException;
import com.fitplan.service.AccountService;
import com.fitplan.service.JsonUtil;
import com.fitplan.service.LoginGuard;
import com.fitplan.service.PasswordHash;
import com.fitplan.service.PasswordPolicy;
import jakarta.servlet.http.HttpServletRequest;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * 账号密码登录：不依赖支付宝应用和公网回调，任何机器上起了后端就能注册、登录、传记录。
 * 支付宝授权登录照旧在 AuthController 那边，两套认的是同一张 users 表上的同一套会话。
 */
@RestController
public class PasswordAuthController {

    /** 账号名基本不限：只卡长度和控制字符，中英文、空格、标点都能用 */
    private static final int NAME_MAX = 32;
    private static final String BAD_CREDENTIALS = "账号或密码不对。再试三次会冷十分钟。";

    private final AccountService account;
    private final LoginGuard guard;

    public PasswordAuthController(AccountService account, LoginGuard guard) {
        this.account = account;
        this.guard = guard;
    }

    @PostMapping("/api/auth/register")
    public Map<String, Object> register(HttpServletRequest request, @RequestBody(required = false) JsonNode body) {
        String loginName = loginNameOf(body);
        String password = PasswordPolicy.forNew(JsonUtil.text(body, "password"), "密码");
        String key = key(request, loginName);
        if (guard.blocked(key)) {
            throw new ApiException(429, "试的次数太多了，" + guard.retryAfterSeconds(key) + " 秒之后再来。");
        }
        long userId;
        try {
            userId = account.createPasswordUser(loginName, PasswordHash.create(password));
        } catch (ApiException e) {
            // 重名这句等于告诉对方「这个账号名有人用了」，所以也记进失败次数，不让人拿注册接口批量试名
            guard.failed(key);
            throw e;
        }
        guard.passed(key);
        // 刚插进去的一行 plan 就是表上的默认值 free，不必再读一遍库
        return issued(userId, loginName, "free", false);
    }

    @PostMapping("/api/auth/login")
    public Map<String, Object> login(HttpServletRequest request, @RequestBody(required = false) JsonNode body) {
        String loginName = loginNameOf(body);
        String password = PasswordPolicy.forLogin(JsonUtil.text(body, "password"));
        String key = key(request, loginName);
        if (guard.blocked(key)) {
            throw new ApiException(429,
                "这个账号试得太多了，" + guard.retryAfterSeconds(key) + " 秒之后再来。");
        }
        Map<String, Object> row = account.passwordUser(loginName);
        if (row == null || !PasswordHash.matches(password, String.valueOf(orEmpty(row.get("password_hash"))))) {
            guard.failed(key);
            // 账号存不存在回同一句话，免得这张表被人一个一个试出来
            throw new ApiException(401, BAD_CREDENTIALS);
        }
        long userId = AccountService.userIdOf(row);
        account.touchLogin(userId);
        guard.passed(key);
        return issued(userId, loginName, account.planState(row), AccountService.mustChangePassword(row));
    }

    /** 登录后强制改密：带着当前会话换新散列，令牌不换，改完继续用 */
    @PostMapping("/api/auth/change-password")
    public Map<String, Object> changePassword(HttpServletRequest request, @RequestBody(required = false) JsonNode body) {
        Map<String, Object> user = account.requireUserAllowPending(TokenSupport.bearer(request), "没有有效会话");
        long userId = AccountService.userIdOf(user);
        String current = JsonUtil.text(body, "currentPassword");
        if (current == null || current.isEmpty()) {
            throw new ApiException(400, "要填当前密码。");
        }
        String next = PasswordPolicy.forNew(JsonUtil.text(body, "newPassword"), "新密码");
        String stored = account.passwordHashOf(userId);
        if (stored == null || !PasswordHash.matches(current, stored)) {
            throw new ApiException(400, "当前密码不对。");
        }
        if (current.equals(next)) {
            throw new ApiException(400, "新密码要和当前密码不一样。");
        }
        account.changePassword(userId, PasswordHash.create(next));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        return out;
    }

    private Map<String, Object> issued(long userId, String loginName, String plan, boolean mustChangePassword) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("token", account.createSession(userId));
        out.put("accountKey", AccountService.accountKeyOf(userId));
        out.put("kind", "password");
        out.put("handle", loginName);
        out.put("plan", plan);
        out.put("mustChangePassword", mustChangePassword);
        return out;
    }

    /** 存的时候统一小写：登录名里那串字母的大小写不该分出两个账号来 */
    private static String loginNameOf(JsonNode body) {
        String raw = JsonUtil.text(body, "loginName");
        if (raw == null || raw.isBlank()) {
            throw new ApiException(400, "要填账号名。");
        }
        String name = raw.trim().toLowerCase(Locale.ROOT);
        if (name.codePointCount(0, name.length()) > NAME_MAX) {
            throw new ApiException(400, "账号名最多 " + NAME_MAX + " 个字符。");
        }
        if (name.codePoints().anyMatch(Character::isISOControl)) {
            throw new ApiException(400, "账号名里不能有控制字符。");
        }
        return name;
    }

    /** 穿透和反向代理后面拿真实来客地址要靠这个头；它只用来当限流键，不参与任何判断 */
    private static String remoteIp(HttpServletRequest request) {
        String remote = request.getRemoteAddr();
        if ("127.0.0.1".equals(remote) || "::1".equals(remote) || "0:0:0:0:0:0:0:1".equals(remote)) {
            String realIp = request.getHeader("X-Real-IP");
            if (realIp != null && !realIp.isBlank()) {
                return realIp.trim();
            }
            String forwarded = request.getHeader("X-Forwarded-For");
            if (forwarded != null && !forwarded.isBlank()) {
                return forwarded.split(",")[0].trim();
            }
        }
        return remote;
    }

    private static String key(HttpServletRequest request, String loginName) {
        return loginName + '|' + remoteIp(request);
    }

    private static String orEmpty(Object value) {
        return value == null ? "" : String.valueOf(value);
    }
}
