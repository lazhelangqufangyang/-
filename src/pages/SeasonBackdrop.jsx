import { useEffect } from 'react';
import './season.css';

/**
 * 记录页的「火车窗」背景：窗外按月份换季节。
 * 现在用静态季节照片，不再加载四段视频；照片放本地，窗框用 CSS 画。
 * 照片来源 Unsplash（免费使用，可随时替换为自有素材）：
 * spring photo-1522383225653-ed111181a951 / summer photo-1501785888041-af3ef285b470
 * autumn photo-1476820865390-c52aeebb9891 / winter photo-1483664852095-d6cc6870702d
 */
const SEASONS = [
  {
    key: 'spring',
    label: '春',
    src: '/images/season/spring.jpg',
  },
  {
    key: 'summer',
    label: '夏',
    src: '/images/season/summer.jpg',
  },
  {
    key: 'winter',
    label: '冬',
    src: '/images/season/winter.jpg',
  },
  {
    key: 'autumn',
    label: '秋',
    src: '/images/season/autumn.jpg',
  },
];

/** 12/1/2 冬、3/4/5 春、6/7/8 夏、9/10/11 秋 */
export function seasonOfMonth(month) {
  if (month === 12 || month === 1 || month === 2)
    return SEASONS[2];
  if (month >= 3 && month <= 5)
    return SEASONS[0];
  if (month >= 6 && month <= 8)
    return SEASONS[1];
  return SEASONS[3];
}

export default function SeasonBackdrop({ month }) {
  const season = seasonOfMonth(month);

  useEffect(() => {
    // 其余季节提前缓存，翻月时直接换图，不再等下载
    SEASONS.forEach((item) => {
      const img = new Image();
      img.src = item.src;
    });
  }, []);

  return (<div className="season-bg" aria-hidden="true">
      <img className="season-photo" key={season.key} src={season.src} alt="" decoding="async"/>
      <div className="season-frame"/>
      <div className="season-scrim"/>
    </div>);
}
