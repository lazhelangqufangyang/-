package com.fitplan.config;

import com.fitplan.service.AccountService;
import com.fitplan.service.AdminService;
import com.fitplan.web.TokenSupport;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Map;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * /api/admin/** 的守卫：没配置管理端、令牌不对、IP 不在白名单，一律回 404，
 * 不给攻击者留「这里有个管理入口」的信号。登录接口由 WebConfig 排除在外。
 */
@Component
public class AdminGuard implements HandlerInterceptor {

    private final AdminService admin;

    public AdminGuard(AdminService admin) {
        this.admin = admin;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
        throws IOException {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        if (!admin.enabled() || !admin.ipAllowed(clientIp(request))) {
            notFound(response);
            return false;
        }
        Map<String, Object> session = admin.sessionByToken(TokenSupport.bearer(request));
        if (session == null) {
            notFound(response);
            return false;
        }
        request.setAttribute("fitplan.admin", session);
        // 首次登录还没改密：只放行看自己、改密、退出，其余管理操作一律拒绝
        if (AccountService.mustChangePassword(session) && !passwordChangePath(request.getRequestURI())) {
            forbidden(response);
            return false;
        }
        return true;
    }

    private static boolean passwordChangePath(String uri) {
        return uri.endsWith("/api/admin/me")
            || uri.endsWith("/api/admin/auth/change-password")
            || uri.endsWith("/api/admin/auth/logout");
    }

    private static void forbidden(HttpServletResponse response) throws IOException {
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"error\":\"首次登录要先修改密码\"}");
    }

    private static void notFound(HttpServletResponse response) throws IOException {
        response.setStatus(HttpServletResponse.SC_NOT_FOUND);
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"error\":\"没有这个接口\"}");
    }

    /** 仅当直连来源是本机回环（Nginx 反代）时才读取 X-Real-IP，避免客户端伪造 */
    private static String clientIp(HttpServletRequest request) {
        String remote = request.getRemoteAddr();
        if ("127.0.0.1".equals(remote) || "::1".equals(remote) || "0:0:0:0:0:0:0:1".equals(remote)) {
            String realIp = request.getHeader("X-Real-IP");
            if (realIp != null && !realIp.isBlank()) {
                return realIp.trim();
            }
        }
        return remote;
    }
}
