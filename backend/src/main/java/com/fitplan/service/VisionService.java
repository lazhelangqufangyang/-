package com.fitplan.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fitplan.config.ApiException;
import com.fitplan.config.FitplanProperties;
import java.net.SocketTimeoutException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * 拍照估热量：把压缩后的图片发给 OpenAI 兼容的视觉接口，要求它只回结构化 JSON。
 * 图片只在这条请求里用，不落盘、不写日志；返回的数字全部由这里再夹一遍范围。
 */
@Service
public class VisionService {

    private static final Logger log = LoggerFactory.getLogger(VisionService.class);

    private static final String UPSTREAM_DOWN = "拍照估算暂时不可用，先手动记这一餐";
    private static final String TIMEOUT = "这张图看得有点久，稍后再试";
    private static final String NOT_CONFIGURED = "拍照估算还没配置";
    private static final String NOT_CLEAR = "这张图没看清，换一张光线更好的、把餐盘拍全";

    private static final String PROMPT = """
        你是「练」这个健身 App 的食物照片估算助手。你只根据照片里看得见的内容估算这一餐，不诊断、不评价身体、不制造饮食焦虑。

        只输出一个 JSON 对象，不要 markdown、不要代码块、不要额外文字：
        {
          "dish": "这餐的简短名字",
          "items": [
            {
              "name": "食物名",
              "grams_low": 80,
              "grams_high": 120,
              "kcal_low": 120,
              "kcal_high": 180,
              "protein_g": 10,
              "carbs_g": 12,
              "fat_g": 4
            }
          ],
          "total_kcal_low": 450,
          "total_kcal_high": 650,
          "confidence": "low|medium|high",
          "assumptions": ["按普通外卖份量估", "酱汁按一勺算"],
          "needs_clarification": false,
          "question": ""
        }

        规则：
        1. 只认照片里看得见的食物和餐具；看不清、被遮挡、只有部分菜品时，confidence 用 low，并在 assumptions 里说明。
        2. 份量按常见中式餐具估：小碗米饭约 130–180g，普通外卖一盒约 300–500g；不确定就给宽区间，不要给一个精确数。
        3. 油、酱、糖、饮料看不到就写进 assumptions，不要假装算进去了；油炸、红烧、糖醋这类做法把区间放宽。
        4. 热量和宏量营养素都用区间；total 必须大致等于 items 相加，不要出现 total 比 items 之和还小的明显矛盾。
        5. 如果照片里没有食物，或无法判断是一餐，返回 needs_clarification=true，question 用一句中文问用户；不要硬编。
        6. 最多 8 个 items；每个名称不超过 20 个字；所有数字都是非负整数，热量单位 kcal，重量单位 g。
        """;

    private final FitplanProperties props;
    private final RestClient client;

    public VisionService(FitplanProperties props) {
        this.props = props;
        int timeoutMs = Math.max(5, props.getVision().getTimeoutSeconds()) * 1000;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(timeoutMs);
        factory.setReadTimeout(timeoutMs);
        this.client = RestClient.builder().requestFactory(factory).build();
    }

    public boolean enabled() {
        return !FitplanProperties.isBlank(props.getVision().getKey());
    }

    public String model() {
        String configured = props.getVision().getModel();
        return FitplanProperties.isBlank(configured) ? "qwen3-vl-plus" : configured.trim();
    }

    public Result recognize(String imageDataUrl, String note) {
        if (!enabled()) {
            throw new ApiException(503, NOT_CONFIGURED);
        }
        String key = props.getVision().getKey().trim();

        List<Map<String, Object>> content = new ArrayList<>();
        content.add(Map.of("type", "text", "text",
            "请估算这张食物照片。" + (note == null || note.isBlank() ? "" : "用户补充：" + note.trim())));
        content.add(Map.of("type", "image_url", "image_url", Map.of("url", imageDataUrl)));
        Map<String, Object> user = new LinkedHashMap<>();
        user.put("role", "user");
        user.put("content", content);

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("model", model());
        payload.put("temperature", 0.1);
        payload.put("max_tokens", 900);
        payload.put("messages", List.of(
            Map.of("role", "system", "content", PROMPT),
            user
        ));

        JsonNode root;
        try {
            String raw = client.post()
                .uri(endpoint())
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + key)
                .contentType(MediaType.APPLICATION_JSON)
                .accept(MediaType.APPLICATION_JSON)
                .body(payload)
                .retrieve()
                .onStatus(HttpStatusCode::isError, (request, response) -> {
                    throw new UpstreamStatusException(response.getStatusCode().value());
                })
                .body(String.class);
            root = raw == null || raw.isBlank() ? null : JsonUtil.MAPPER.readTree(raw);
        } catch (UpstreamStatusException e) {
            log.warn("[vision] 上游状态 {}，按 502 回前端", e.status());
            throw new ApiException(502, UPSTREAM_DOWN);
        } catch (ResourceAccessException e) {
            if (timedOut(e)) {
                log.warn("[vision] 上游超时，按 504 回前端");
                throw new ApiException(504, TIMEOUT);
            }
            log.warn("[vision] 连不上上游（{}），按 502 回前端", e.getClass().getSimpleName());
            throw new ApiException(502, UPSTREAM_DOWN);
        } catch (Exception e) {
            log.warn("[vision] 上游调用失败（{}），按 502 回前端", e.getClass().getSimpleName());
            throw new ApiException(502, UPSTREAM_DOWN);
        }

        String text = textOf(root);
        if (text.isBlank()) {
            log.warn("[vision] 上游没有返回内容");
            throw new ApiException(502, NOT_CLEAR);
        }
        Map<String, Object> meal;
        try {
            meal = normalize(JsonUtil.MAPPER.readTree(jsonPart(text)));
        } catch (ApiException e) {
            throw e;
        } catch (Exception e) {
            log.warn("[vision] 返回不是合法 JSON，按 422 回前端");
            throw new ApiException(422, NOT_CLEAR);
        }
        return new Result(meal, intAt(root, "usage", "prompt_tokens"), intAt(root, "usage", "completion_tokens"));
    }

    private static Map<String, Object> normalize(JsonNode node) {
        if (node == null || !node.isObject()) {
            throw new ApiException(422, NOT_CLEAR);
        }
        String dish = clip(node.path("dish").asText(""), 40);
        if (dish.isBlank()) {
            dish = "这一餐";
        }
        List<Map<String, Object>> items = new ArrayList<>();
        int totalLow = 0;
        int totalHigh = 0;
        JsonNode rawItems = node.path("items");
        if (rawItems.isArray()) {
            for (JsonNode item : rawItems) {
                if (items.size() >= 8) {
                    break;
                }
                String name = clip(item.path("name").asText(""), 24);
                if (name.isBlank()) {
                    continue;
                }
                int low = clamp(item.path("kcal_low").asInt(0), 0, 4000);
                int high = clamp(item.path("kcal_high").asInt(low), low, 4000);
                Map<String, Object> out = new LinkedHashMap<>();
                out.put("name", name);
                out.put("grams_low", clamp(item.path("grams_low").asInt(0), 0, 3000));
                out.put("grams_high", clamp(item.path("grams_high").asInt(0), 0, 3000));
                out.put("kcal_low", low);
                out.put("kcal_high", high);
                out.put("protein_g", clamp(item.path("protein_g").asInt(0), 0, 500));
                out.put("carbs_g", clamp(item.path("carbs_g").asInt(0), 0, 800));
                out.put("fat_g", clamp(item.path("fat_g").asInt(0), 0, 500));
                items.add(out);
                totalLow += low;
                totalHigh += high;
            }
        }
        if (items.isEmpty()) {
            throw new ApiException(422, NOT_CLEAR);
        }
        int declaredLow = clamp(node.path("total_kcal_low").asInt(0), 0, 6000);
        int declaredHigh = clamp(node.path("total_kcal_high").asInt(0), 0, 6000);
        int low = declaredLow > 0 ? declaredLow : totalLow;
        int high = declaredHigh > 0 ? declaredHigh : totalHigh;
        if (high < low) {
            int swap = low;
            low = high;
            high = swap;
        }
        // 总量不能和条目之和差太远，否则两个数字都不可信，直接按条目和给
        if (low > 0 && totalLow > 0 && (low < totalLow * 0.6 || low > totalLow * 1.6)) {
            low = totalLow;
        }
        if (high > 0 && totalHigh > 0 && (high < totalHigh * 0.6 || high > totalHigh * 1.6)) {
            high = totalHigh;
        }
        if (high < low) {
            high = low;
        }

        List<String> assumptions = new ArrayList<>();
        JsonNode rawAssumptions = node.path("assumptions");
        if (rawAssumptions.isArray()) {
            for (JsonNode a : rawAssumptions) {
                String s = clip(a.asText(""), 80);
                if (!s.isBlank() && assumptions.size() < 5) {
                    assumptions.add(s);
                }
            }
        }
        if (assumptions.isEmpty()) {
            assumptions.add("按照片里看得见的份量估算，油和酱可能没算全");
        }

        String confidence = node.path("confidence").asText("low");
        if (!List.of("low", "medium", "high").contains(confidence)) {
            confidence = "low";
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("dish", dish);
        out.put("items", items);
        out.put("total_kcal_low", low);
        out.put("total_kcal_high", high);
        out.put("confidence", confidence);
        out.put("assumptions", assumptions);
        out.put("needs_clarification", node.path("needs_clarification").asBoolean(false));
        out.put("question", clip(node.path("question").asText(""), 80));
        return out;
    }

    private String endpoint() {
        String base = props.getVision().getBaseUrl();
        if (FitplanProperties.isBlank(base)) {
            base = "https://dashscope.aliyuncs.com/compatible-mode/v1";
        }
        return base.trim().replaceAll("/+$", "") + "/chat/completions";
    }

    private static String textOf(JsonNode root) {
        JsonNode content = root == null ? null : root.path("choices").path(0).path("message").path("content");
        if (content == null || content.isMissingNode() || content.isNull()) {
            return "";
        }
        if (content.isTextual()) {
            return content.asText().trim();
        }
        if (content.isArray()) {
            StringBuilder out = new StringBuilder();
            for (JsonNode part : content) {
                if (part.isTextual()) {
                    out.append(part.asText());
                }
                else if ("text".equals(part.path("type").asText())) {
                    out.append(part.path("text").asText(""));
                }
            }
            return out.toString().trim();
        }
        return "";
    }

    private static String jsonPart(String content) {
        String cleaned = content == null ? "" : content.replace("```json", "").replace("```", "").trim();
        int first = cleaned.indexOf('{');
        int last = cleaned.lastIndexOf('}');
        if (first < 0 || last <= first) {
            return cleaned;
        }
        return cleaned.substring(first, last + 1);
    }

    private static String clip(String value, int max) {
        if (value == null) {
            return "";
        }
        String s = value.replaceAll("\\s+", " ").trim();
        return s.substring(0, Math.min(max, s.length()));
    }

    private static int clamp(int value, int low, int high) {
        return Math.max(low, Math.min(high, value));
    }

    private static int intAt(JsonNode root, String parent, String field) {
        JsonNode value = root.path(parent).path(field);
        return value.isNumber() ? Math.max(0, value.asInt()) : 0;
    }

    private static boolean timedOut(Throwable error) {
        for (Throwable cause = error; cause != null; cause = cause.getCause()) {
            if (cause instanceof SocketTimeoutException) {
                return true;
            }
        }
        return false;
    }

    private static final class UpstreamStatusException extends RuntimeException {

        private final int status;

        UpstreamStatusException(int status) {
            this.status = status;
        }

        int status() {
            return status;
        }
    }

    public record Result(Map<String, Object> meal, int promptTokens, int completionTokens) {
    }
}
