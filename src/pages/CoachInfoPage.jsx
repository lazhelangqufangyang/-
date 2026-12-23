import { useEffect, useState } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { readAiStatus } from '../coach/llm.js';
import '../coach/coach.css';

const CAN = [
    { title: '改以后每周', example: '以后不要有氧', desc: '有氧归零，力量动作和组数不动；以后每周都这样，已记的组不丢。' },
    { title: '改每周的某一天', example: '周三改成背', desc: '默认以后每周三都练背；说「这周三」才只改本周，先看预览再确认。' },
    { title: '记一次训练', example: '记今天练了肩和腹 / 记今天跑步 40 分钟', desc: '写进记录页；没说的动作和组数不会编，跑步、太极、打球这类只记时长。' },
    { title: '记体重腰围', example: '今天体重 72.3', desc: '同一天再记会覆盖，不堆重复点。' },
    { title: '记部位疼痛', example: '膝盖疼', desc: '记下哪个部位不舒服，之后的排课会避开让该部位受压的动作；先看预览再确认。' },
    { title: '问动作', example: '为什么深蹲膝盖疼', desc: '列可能因素、红旗和替代动作；不诊断。' },
    { title: '问计划', example: '这周为什么这么排', desc: '按你的档案、伤病和记录解释，不套模板。' },
    { title: '问专项怎么补', example: '打篮球怎么补力量', desc: '按专项需求分析给交叉训练建议：弹跳、侧向移动、踝膝稳定、核心抗旋等。' },
    { title: '拍照估热量', example: '饮食页 → 拍照估热量 → 教练页', desc: '教练给热量区间、蛋白/碳水/脂肪和逐项克数；克数可改，确认后再记进饮食，照片不保存。' }
];

const WONT = [
    '不诊断伤病、不判断疼痛的原因，也不开药。',
    '不安排 1RM、冲极限，不给虚高的重量。',
    '不给低于女 1600 / 男 2000 kcal 的方案，不设计超过 24 小时的断食。',
    '不替你改已经记下的组和体重记录，除非你确认。',
    '不做与训练无关的通用问答。',
    '不保证单张照片的热量精确，误差常见 ±20–30%；油、酱和隐藏配料可能没算全。'
];

export default function CoachInfoPage({ onGo }) {
    const [status, setStatus] = useState(null);

    useEffect(() => {
        let alive = true;
        readAiStatus()
            .then((s) => { if (alive)
            setStatus(s); })
            .catch(() => { if (alive)
            setStatus(null); });
        return () => {
            alive = false;
        };
    }, []);

    const pro = Boolean(status?.pro);
    const enabled = Boolean(status?.enabled);

    return (<div className="coach-info">
      <header className="coach-info-head">
        <h1>AI 教练能做什么</h1>
        <p>说一句，它按应用的规则改；改之前先给你看改动，改完能撤销。改计划、记训练、记体重都在本机完成；只有问答会走模型。</p>
      </header>

      <div className="coach-info-quota">
        <div>
          <b>{pro ? (enabled ? 'Pro · AI 问答可用' : 'Pro · 模型还没配置') : '免费版'}</b>
          <small>
            {pro && enabled
                ? '改计划、记训练不消耗问答次数；问答每天有额度，用完明天恢复'
                : '本机命令免费；问答是 Pro 权益'}
          </small>
        </div>
        {pro ? (<button type="button" className="btn primary sm" onClick={() => onGo('#/train')}>
            去用
            <ArrowRight size={14}/>
          </button>) : (<button type="button" className="btn primary sm" onClick={() => onGo('#/settings/account')}>升级 Pro</button>)}
      </div>

      <div className="coach-info-grid">
        {CAN.map((c) => (<div className="coach-info-card" key={c.title}>
          <b>{c.title}</b>
          <p>{c.desc}</p>
          <span className="coach-info-example">{c.example}</span>
        </div>))}
      </div>

      <section className="coach-info-section">
        <h2>它不会做</h2>
        <ul>
          {WONT.map((w) => (<li key={w}>{w}</li>))}
        </ul>
      </section>

      <section className="coach-info-section">
        <h2>怎么用</h2>
        <ul>
          <li>底部「教练」Tab（运动页的 AI 教练也会跳到这里），说一句要做什么。</li>
          <li>有模型时先由模型判断：你是在问、记饮食、记训练、记体重，还是改计划；问句不会被记成一餐。</li>
          <li>它先给预览：改哪几天、少几分钟、加哪些动作；确认后落地，底部 8 秒内可撤销。</li>
          <li>模型不可用或免费账号时，改计划、记训练、记体重走本机命令，仍然可用。</li>
          <li>对话只在当前浏览会话里，关掉页面就清空；不会写进训练记录。</li>
        </ul>
      </section>

      <div className="coach-info-quota">
        <div>
          <b>安全边界</b>
          <small>不诊断、不冲极限、不断食；红旗情况先停练就医。</small>
        </div>
        <ShieldCheck size={18} aria-hidden="true"/>
      </div>
    </div>);
}
