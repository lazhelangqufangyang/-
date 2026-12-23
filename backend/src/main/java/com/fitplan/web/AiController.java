package com.fitplan.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.fitplan.config.ApiException;
import com.fitplan.config.FitplanProperties;
import com.fitplan.service.AccountService;
import com.fitplan.service.AiQuotaService;
import com.fitplan.service.AiService;
import com.fitplan.service.JsonUtil;
import com.fitplan.service.VisionService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * AI 教练的代理接口。前端只把问题和一份压缩过的训练摘要发过来，
 * 系统提示、模型地址、key、额度和错误映射全在服务端，客户端改不了。
 */
@RestController
public class AiController {

    private static final Logger log = LoggerFactory.getLogger(AiController.class);
    /** 多轮对话的历史：只接受 user / assistant，条数和总字数都设上限，避免把请求撑爆 */
    private static final int MAX_HISTORY_MESSAGES = 40;
    private static final int MAX_HISTORY_CHARS = 12000;
    private static final int MAX_HISTORY_ITEM_CHARS = 1200;

    private final AccountService account;
    private final AiService ai;
    private final VisionService vision;
    private final AiQuotaService quota;
    private final FitplanProperties props;

    public AiController(AccountService account, AiService ai, VisionService vision,
                        AiQuotaService quota, FitplanProperties props) {
        this.account = account;
        this.ai = ai;
        this.vision = vision;
        this.quota = quota;
        this.props = props;
    }

    /** 前端用来决定按钮显不显示：配没配 key、是不是 Pro、今天还剩几次。永远 200，未登录才 401。 */
    @GetMapping("/api/ai/status")
    public Map<String, Object> status(HttpServletRequest request) {
        Map<String, Object> user = account.requireUser(TokenSupport.bearer(request), "先登录再用 AI 教练");
        boolean pro = "pro".equals(account.planState(user));
        int limit = limit();
        boolean unlimited = limit < 0;
        int used = pro ? quota.usedToday(AccountService.userIdOf(user)) : 0;
        int photoLimit = photoLimit();
        int photoUsed = pro ? quota.usedPhotosToday(AccountService.userIdOf(user)) : 0;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("enabled", ai.enabled());
        out.put("visionEnabled", vision.enabled());
        out.put("pro", pro);
        out.put("remaining", pro ? (unlimited ? -1 : Math.max(0, limit - used)) : 0);
        // limit = -1 表示不限次数；前端据此隐藏「今天还剩 x / y」
        out.put("limit", unlimited ? -1 : limit);
        out.put("photoRemaining", pro ? (photoLimit < 0 ? -1 : Math.max(0, photoLimit - photoUsed)) : 0);
        out.put("photoLimit", photoLimit < 0 ? -1 : photoLimit);
        out.put("model", ai.model());
        out.put("visionModel", vision.model());
        return out;
    }

    /**
     * 问一次 AI 教练。次数先原子扣掉再调上游，上游失败也不退 —— 否则拿失败请求刷接口没有成本。
     * 错误只用固定话术：上游原文、key、url 都不回给前端。
     */
    @PostMapping("/api/ai/chat")
    public ResponseEntity<Map<String, Object>> chat(@RequestBody(required = false) JsonNode body,
                                                    HttpServletRequest request) {
        Map<String, Object> user = account.requireUser(TokenSupport.bearer(request), "先登录再用 AI 教练");

        String text = JsonUtil.text(body, "text");
        text = text == null ? "" : text.trim();
        int maxInput = Math.max(1, props.getAi().getMaxInputChars());
        if (text.isEmpty()) {
            throw new ApiException(400, "问题不能空着，想问什么写一句。");
        }
        if (text.length() > maxInput) {
            throw new ApiException(400, "问题太长了（最多 " + maxInput + " 个字），精简一下再问。");
        }

        String context = JsonUtil.text(body, "context");
        context = context == null ? "" : context.trim();
        int maxContext = Math.max(1, props.getAi().getMaxContextChars());
        if (context.length() > maxContext) {
            throw new ApiException(400, "训练数据摘要太长了（最多 " + maxContext + " 个字），精简一下再发。");
        }

        // route = 先判断这句话是咨询、记饮食、记训练、记体重还是改计划；tools = 模型自己选工具；chat = 直接回答
        String mode = JsonUtil.text(body, "mode");
        boolean route = "route".equals(mode);
        boolean tools = "tools".equals(mode);
        // 前几轮说过的话一起带给模型，否则追问两次它就不记得用户最初要排什么了
        List<Map<String, String>> history = readHistory(body);

        if (!ai.enabled()) {
            throw new ApiException(503, "AI 还没配置，请稍后再试");
        }
        if (!"pro".equals(account.planState(user))) {
            throw new ApiException(402, "AI 教练是 Pro 权益：升级后可用；本机改计划仍然免费。");
        }

        long userId = AccountService.userIdOf(user);
        int limit = limit();
        boolean unlimited = limit < 0;
        // 不限次数时仍然记账（token 与次数都写进 ai_usage），只是不做上限判断
        AiQuotaService.Reservation reserved = quota.reserve(userId, unlimited ? Integer.MAX_VALUE : limit);
        if (!reserved.granted()) {
            log.info("[ai] user={} status=429 limit={}", userId, limit);
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("error", "今天的 AI 次数用完了，明天再来；本机改计划不受影响。");
            out.put("remaining", 0);
            out.put("limit", limit);
            return ResponseEntity.status(429).body(out);
        }

        long start = System.currentTimeMillis();
        AiService.Answer answer;
        try {
            answer = tools ? ai.routeTools(text, context, history) : route ? ai.route(text, context, history) : ai.answer(text, context, history);
        } catch (ApiException e) {
            log.info("[ai] user={} mode={} status={} {}ms",
                userId, tools ? "tools" : route ? "route" : "chat", e.status(), System.currentTimeMillis() - start);
            throw e;
        }
        quota.addTokens(userId, reserved.day(), answer.promptTokens(), answer.completionTokens());
        log.info("[ai] user={} mode={} status=200 {}ms tokens={}/{}",
            userId, tools ? "tools" : route ? "route" : "chat", System.currentTimeMillis() - start,
            answer.promptTokens(), answer.completionTokens());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("reply", answer.reply());
        if (answer.intent() != null) {
            out.put("intent", answer.intent());
        }
        if (answer.calls() != null) {
            try {
                out.put("calls", JsonUtil.MAPPER.readTree(answer.calls()));
            } catch (Exception e) {
                log.warn("[ai] 工具调用结果不是合法 JSON，忽略");
            }
        }
        out.put("remaining", unlimited ? -1 : reserved.remaining());
        out.put("limit", unlimited ? -1 : limit);
        out.put("model", ai.model());
        return ResponseEntity.ok(out);
    }

    /**
     * 拍照估热量。图片用 data URL 传，服务端只做大小/格式检查后转发给视觉模型，
     * 不落盘、不写日志；次数单独记在 ai_usage.photos。
     */
    @PostMapping("/api/ai/meal-photo")
    public ResponseEntity<Map<String, Object>> mealPhoto(@RequestBody(required = false) JsonNode body,
                                                        HttpServletRequest request) {
        Map<String, Object> user = account.requireUser(TokenSupport.bearer(request), "先登录再用拍照估算");
        if (!vision.enabled()) {
            throw new ApiException(503, "拍照估算还没配置");
        }
        if (!"pro".equals(account.planState(user))) {
            throw new ApiException(402, "拍照估热量是 Pro 权益：升级后可用；手动记一餐仍然免费。");
        }

        String image = JsonUtil.text(body, "image");
        image = image == null ? "" : image.trim();
        String prefix = "data:image/";
        if (image.length() < prefix.length() || !image.startsWith(prefix) || !image.contains(";base64,")) {
            throw new ApiException(400, "照片格式不对，只收 JPG、PNG 或 WebP。");
        }
        String mime = image.substring(prefix.length(), image.indexOf(";base64,")).toLowerCase();
        if (!mime.equals("jpeg") && !mime.equals("jpg") && !mime.equals("png") && !mime.equals("webp")) {
            throw new ApiException(400, "照片格式不对，只收 JPG、PNG 或 WebP。");
        }
        int maxBytes = Math.max(100_000, props.getVision().getMaxImageBytes());
        if (image.length() > (long) maxBytes * 4 / 3 + 200) {
            throw new ApiException(413, "照片太大了，压缩到 1024px 以内再试。");
        }

        String note = JsonUtil.text(body, "note");
        note = note == null ? "" : note.trim();
        if (note.length() > 200) {
            throw new ApiException(400, "补充说明最多 200 个字。");
        }

        long userId = AccountService.userIdOf(user);
        int photoLimit = photoLimit();
        boolean unlimited = photoLimit < 0;
        AiQuotaService.Reservation reserved = quota.reservePhoto(userId, unlimited ? Integer.MAX_VALUE : photoLimit);
        if (!reserved.granted()) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("error", "今天的拍照次数用完了，明天再来；手动记一餐不受影响。");
            out.put("photoRemaining", 0);
            out.put("photoLimit", photoLimit);
            return ResponseEntity.status(429).body(out);
        }

        long start = System.currentTimeMillis();
        VisionService.Result result;
        try {
            result = vision.recognize(image, note);
        } catch (ApiException e) {
            log.info("[vision] user={} status={} {}ms", userId, e.status(), System.currentTimeMillis() - start);
            throw e;
        }
        quota.addTokens(userId, reserved.day(), result.promptTokens(), result.completionTokens());
        log.info("[vision] user={} status=200 {}ms tokens={}/{}",
            userId, System.currentTimeMillis() - start, result.promptTokens(), result.completionTokens());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("meal", result.meal());
        out.put("photoRemaining", unlimited ? -1 : reserved.remaining());
        out.put("photoLimit", photoLimit);
        out.put("model", vision.model());
        return ResponseEntity.ok(out);
    }

    /** 每日上限：正数=每天这么多次；0=全部关掉；负数=不限次数。 */
    private int limit() {
        return props.getAi().getDailyTurns();
    }

    private int photoLimit() {
        return props.getVision().getDailyPhotos();
    }

    /** 只取 user / assistant 的纯文本，丢弃 notice、图片和不成形的内容 */
    private static List<Map<String, String>> readHistory(JsonNode body) {
        List<Map<String, String>> out = new ArrayList<>();
        JsonNode history = body == null ? null : body.get("history");
        if (history == null || !history.isArray())
            return out;
        for (JsonNode item : history) {
            if (item == null || !item.isObject())
                continue;
            String role = JsonUtil.text(item, "role");
            String content = JsonUtil.text(item, "content");
            if (role == null || content == null)
                continue;
            role = role.trim();
            if (!"user".equals(role) && !"assistant".equals(role))
                continue;
            content = content.trim();
            if (content.isEmpty())
                continue;
            if (content.length() > MAX_HISTORY_ITEM_CHARS)
                content = content.substring(0, MAX_HISTORY_ITEM_CHARS);
            Map<String, String> one = new LinkedHashMap<>();
            one.put("role", role);
            one.put("content", content);
            out.add(one);
        }
        if (out.size() > MAX_HISTORY_MESSAGES)
            out = new ArrayList<>(out.subList(out.size() - MAX_HISTORY_MESSAGES, out.size()));
        int total = 0;
        for (Map<String, String> one : out)
            total += one.get("content").length();
        while (total > MAX_HISTORY_CHARS && out.size() > 1) {
            total -= out.get(0).get("content").length();
            out.remove(0);
        }
        return out;
    }
}
