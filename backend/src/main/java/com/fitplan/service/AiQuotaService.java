package com.fitplan.service;

import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * AI 教练的每日额度：只记次数和 token，不存对话内容。
 * 扣次数是原子操作 —— 先拿行锁判断今天还没超，再 +1，超了就一次都不扣；
 * 调用模型失败也不退次数，否则拿失败请求刷接口就没有成本了。
 */
@Service
public class AiQuotaService {

    private final JdbcTemplate jdbc;

    public AiQuotaService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 今天已经用掉的次数；没有行就是 0。日期按数据库的 CURDATE() 算。 */
    public int usedToday(long userId) {
        List<Integer> rows = jdbc.queryForList(
            "SELECT turns FROM ai_usage WHERE user_id = ? AND day = CURDATE() LIMIT 1",
            Integer.class, userId);
        return rows.isEmpty() || rows.get(0) == null ? 0 : rows.get(0);
    }

    /** 今天已经用掉的拍照次数；和文字问答分开计数。 */
    public int usedPhotosToday(long userId) {
        List<Integer> rows = jdbc.queryForList(
            "SELECT photos FROM ai_usage WHERE user_id = ? AND day = CURDATE() LIMIT 1",
            Integer.class, userId);
        return rows.isEmpty() || rows.get(0) == null ? 0 : rows.get(0);
    }

    /**
     * 占一次额度。先确保今天这一行存在（已存在就空更新，顺带拿到行锁），
     * 再 SELECT ... FOR UPDATE 判断是否还有余量，最后原子 +1。
     * 用一个事务包住，同一用户并发请求会在这里排队。
     */
    @Transactional
    public Reservation reserve(long userId, int limit) {
        String day = jdbc.queryForObject("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d')", String.class);
        jdbc.update(
            "INSERT INTO ai_usage (user_id, day, turns) VALUES (?, ?, 0)"
                + " ON DUPLICATE KEY UPDATE turns = turns",
            userId, day);
        Integer turns = jdbc.queryForObject(
            "SELECT turns FROM ai_usage WHERE user_id = ? AND day = ? FOR UPDATE",
            Integer.class, userId, day);
        int used = turns == null ? 0 : turns;
        if (used >= limit) {
            return new Reservation(day, used, limit, false);
        }
        jdbc.update(
            "INSERT INTO ai_usage (user_id, day, turns) VALUES (?, ?, 1)"
                + " ON DUPLICATE KEY UPDATE turns = turns + 1",
            userId, day);
        return new Reservation(day, used + 1, limit, true);
    }

    /** 占一次拍照额度；逻辑和 reserve 一样，只是计数列换成 photos。 */
    @Transactional
    public Reservation reservePhoto(long userId, int limit) {
        String day = jdbc.queryForObject("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d')", String.class);
        jdbc.update(
            "INSERT INTO ai_usage (user_id, day, photos) VALUES (?, ?, 0)"
                + " ON DUPLICATE KEY UPDATE photos = photos",
            userId, day);
        Integer photos = jdbc.queryForObject(
            "SELECT photos FROM ai_usage WHERE user_id = ? AND day = ? FOR UPDATE",
            Integer.class, userId, day);
        int used = photos == null ? 0 : photos;
        if (used >= limit) {
            return new Reservation(day, used, limit, false);
        }
        jdbc.update(
            "INSERT INTO ai_usage (user_id, day, photos) VALUES (?, ?, 1)"
                + " ON DUPLICATE KEY UPDATE photos = photos + 1",
            userId, day);
        return new Reservation(day, used + 1, limit, true);
    }

    /** 成功回答后把 token 累加进当天那一行；日期沿用占额度时数据库给的那天。 */
    public void addTokens(long userId, String day, int promptTokens, int completionTokens) {
        if (promptTokens <= 0 && completionTokens <= 0) {
            return;
        }
        jdbc.update(
            "UPDATE ai_usage SET prompt_tokens = prompt_tokens + ?, completion_tokens = completion_tokens + ?"
                + " WHERE user_id = ? AND day = ?",
            promptTokens, completionTokens, userId, day);
    }

    /** granted=false 时 used 是当天已用的次数（>= limit），remaining 固定为 0。 */
    public record Reservation(String day, int used, int limit, boolean granted) {

        public int remaining() {
            return granted ? Math.max(0, limit - used) : 0;
        }
    }
}
