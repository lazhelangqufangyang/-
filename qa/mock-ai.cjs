/* 本地联调用的假模型：支持 chat 和 route 两种模式，验证代理、额度和前端链路。
   真接 DeepSeek 时把 FITPLAN_AI_BASE_URL 指向官方地址即可，这个文件不参与生产。 */
const http = require('http');

const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
        if (!req.url.includes('/chat/completions') || req.method !== 'POST') {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'not found' }));
            return;
        }
        let payload = {};
        try {
            payload = JSON.parse(body || '{}');
        }
        catch {
            payload = {};
        }
        const system = payload.messages?.find((m) => m.role === 'system')?.content ?? '';
        const userNode = payload.messages?.find((m) => m.role === 'user')?.content;
        const user = typeof userNode === 'string' ? userNode : '';
        const isRoute = system.includes('意图路由器');
        const isVision = system.includes('食物照片估算助手');

        let content;
        if (isVision) {
            content = JSON.stringify({
                dish: '鸡胸肉饭',
                items: [
                    { name: '米饭', grams_low: 130, grams_high: 180, kcal_low: 170, kcal_high: 230, protein_g: 4, carbs_g: 40, fat_g: 1 },
                    { name: '鸡胸肉', grams_low: 100, grams_high: 140, kcal_low: 110, kcal_high: 160, protein_g: 24, carbs_g: 0, fat_g: 2 },
                    { name: '西兰花', grams_low: 80, grams_high: 120, kcal_low: 30, kcal_high: 50, protein_g: 2, carbs_g: 5, fat_g: 0 }
                ],
                total_kcal_low: 310,
                total_kcal_high: 440,
                confidence: 'medium',
                assumptions: ['按普通外卖份量估', '油和酱可能没算全'],
                needs_clarification: false,
                question: ''
            });
        }
        else if (isRoute) {
            const question = /多少|怎么|合适|为什么|建议|推荐|能不能|要不要|吗/.test(user);
            let intent = 'answer';
            if (!question && /吃了|喝了|早餐|午餐|晚餐|加餐|蛋白粉/.test(user))
                intent = 'log_meal';
            else if (!question && /练了|做了/.test(user))
                intent = 'log_activity';
            else if (!question && /体重|腰围/.test(user))
                intent = 'log_measure';
            else if (!question && /改|不要有氧|别排|休息|以后/.test(user))
                intent = 'edit_plan';
            else if (!user)
                intent = 'clarify';

            let reply = '好，我先给你看。';
            if (intent === 'answer')
                reply = user.includes('蛋白粉')
                    ? '**蛋白粉不是必须的，先看全天蛋白够不够**\n\n**先算总量**\n- 你 80kg，目标约 1.6–2.0g/kg\n- 一天 128–160g，优先从三餐拿\n- 训练后补一勺只是补缺口'
                    : '先停一下：深蹲到最低点时膝内侧刺痛，常见原因之一是膝内扣，另外需要排查踝背屈幅度和下蹲深度。今天先换成箱式深蹲或减小幅度，重量降一档；如果夜间痛、发麻或肿胀，先就医。';
            else if (intent === 'clarify')
                reply = '你是想记下来，还是想问怎么安排？说具体一点。';

            content = JSON.stringify({ intent, reply });
        }
        else {
            content = '先停一下：深蹲到最低点时膝内侧刺痛，常见原因之一是膝内扣，另外需要排查踝背屈幅度和下蹲深度。今天先换成箱式深蹲或减小幅度，重量降一档；如果夜间痛、发麻或肿胀，先就医。';
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
            choices: [{ message: { content } }],
            usage: { prompt_tokens: 1200, completion_tokens: 96 }
        }));
    });
});

server.listen(8899, '127.0.0.1', () => {
    console.log('mock-ai listening on http://127.0.0.1:8899/v1');
});
