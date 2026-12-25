package com.fitplan.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.fitplan.config.ApiException;
import com.fitplan.config.FitplanProperties;
import com.fitplan.service.AccountService;
import com.fitplan.service.AlipayClient;
import com.fitplan.service.JsonUtil;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 支付宝授权码登录：发起授权、接回调、换 token、认人、发会话，最后带着令牌跳回前端。 */
@RestController
public class AuthController {

    private final AccountService account;
    private final AlipayClient alipay;
    private final FitplanProperties props;

    public AuthController(AccountService account, AlipayClient alipay, FitplanProperties props) {
        this.account = account;
        this.alipay = alipay;
        this.props = props;
    }

    @GetMapping("/api/auth/alipay/start")
    public void start(HttpServletResponse response) throws IOException {
        List<String> missing = alipay.alipayMissing();
        if (!missing.isEmpty()) {
            throw new ApiException(400, "后端还没配支付宝：" + String.join(" / ", missing));
        }
        String state = AlipayClient.randomState();
        account.putState(state);
        response.addHeader("Set-Cookie", "fitplan_oauth_state=" + state + "; Path=/api/auth/alipay/callback; HttpOnly; SameSite=Lax; Max-Age=600");
        redirect(response, alipay.authorizeUrl(state));
    }

    @GetMapping("/api/auth/alipay/callback")
    public void callback(@RequestParam(value = "auth_code", required = false) String authCode,
                         @RequestParam(value = "state", required = false) String state,
                         HttpServletRequest request,
                         HttpServletResponse response) throws IOException {
        if (authCode == null || authCode.isEmpty()) {
            throw new ApiException(400, "回调里没有 auth_code，可能是你在授权页取消了。");
        }
        String cookieState = null;
        if (request.getCookies() != null) {
            for (Cookie c : request.getCookies()) {
                if ("fitplan_oauth_state".equals(c.getName())) {
                    cookieState = c.getValue();
                    break;
                }
            }
        }
        response.addHeader("Set-Cookie", "fitplan_oauth_state=; Path=/api/auth/alipay/callback; HttpOnly; SameSite=Lax; Max-Age=0");
        if (state == null || state.isEmpty() || !state.equals(cookieState) || !account.takeState(state)) {
            throw new ApiException(400, "state 对不上或已过期，这次登录不接。回设置页重新点登录。");
        }
        JsonNode tokenRes = alipay.oauthToken(authCode);
        JsonNode info = alipay.userInfo(JsonUtil.text(tokenRes, "access_token"));
        String uid = firstNonEmpty(
            JsonUtil.text(info, "user_id"),
            JsonUtil.text(info, "alipay_user_id"),
            JsonUtil.text(tokenRes, "user_id"),
            JsonUtil.text(tokenRes, "alipay_user_id"));
        if (uid == null) {
            throw new ApiException(502, "支付宝没回 user_id，无法认人。");
        }
        long userId = account.upsertUser(uid);
        String session = account.createSession(userId);
        // 令牌走 URL 片段：片段不进服务端访问日志，也不随 Referer 发给第三方
        redirect(response, props.trimmedFront() + "/#token=" + session);
    }

    private static void redirect(HttpServletResponse response, String location) {
        response.setStatus(HttpServletResponse.SC_FOUND);
        response.setHeader("Location", location);
        response.setHeader("Cache-Control", "no-store");
    }

    private static String firstNonEmpty(String... values) {
        for (String value : values) {
            if (value != null && !value.isEmpty()) {
                return value;
            }
        }
        return null;
    }
}
