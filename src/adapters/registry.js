import { DouyinAdapter } from './douyin.js';
import { KuaishouAdapter } from './kuaishou.js';
import { ChannelsAdapter } from './channels.js';
import { XiaohongshuAdapter } from './xiaohongshu.js';
import { BilibiliAdapter } from './bilibili.js';
import { XiguaAdapter } from './xigua.js';
import { ToutiaoAdapter } from './toutiao.js';
import { BaijiahaoAdapter } from './baijiahao.js';
import { QieAdapter } from './qie.js';
import { WechatMpAdapter } from './wechat_mp.js';
import { WeiboAdapter } from './weibo.js';
import { ZhihuAdapter } from './zhihu.js';
import { SohuAdapter } from './sohu.js';
import { NeteaseAdapter } from './netease.js';
import { DayuAdapter } from './dayu.js';
import { IqiyiAdapter } from './iqiyi.js';
import { YidianAdapter } from './yidian.js';
import { YoutubeAdapter } from './youtube.js';
import { TiktokAdapter } from './tiktok.js';
import { XAdapter } from './x.js';

const adapterList = [
  // 国内短视频主力
  new DouyinAdapter(),
  new KuaishouAdapter(),
  new ChannelsAdapter(),
  new XiaohongshuAdapter(),
  new BilibiliAdapter(),
  new XiguaAdapter(),
  // 国内综合自媒体
  new ToutiaoAdapter(),
  new BaijiahaoAdapter(),
  new QieAdapter(),
  new WechatMpAdapter(),
  new WeiboAdapter(),
  new ZhihuAdapter(),
  new SohuAdapter(),
  new NeteaseAdapter(),
  new DayuAdapter(),
  new IqiyiAdapter(),
  new YidianAdapter(),
  // 海外出海平台
  new YoutubeAdapter(),
  new TiktokAdapter(),
  new XAdapter()
];

export const adapters = Object.fromEntries(adapterList.map((a) => [a.id, a]));

export function getAdapter(platformId) {
  const adapter = adapters[platformId];
  if (!adapter) {
    throw new Error(`不支持的平台类型：${platformId}`);
  }
  return adapter;
}

export function listPlatforms() {
  return adapterList.map((a) => a.getMetadata());
}
