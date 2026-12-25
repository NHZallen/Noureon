// The words of a dictation (voice input): the pieces put together, how they join what is already in the box, and Traditional Chinese for a screen in it (the speech models
// often write Chinese in Simplified characters). Pure: no window; the dictionary of the characters is loaded only when a text needs it (voice-traditional.js).

import { splitAtQuiet, wavOfSamples } from './voice-audio.js';

// Chinese and Japanese characters and their full-width marks: between two of these no space is put.
const WIDE = /[\u2e80-\u2fff\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uff60]/;

/** `words` as they follow `before`: with a space between them where one is written. */
export function spacedAfter(before, words) {
  if (!words || !before || /\s$/.test(before)) return words;
  if (WIDE.test(before.at(-1)) && WIDE.test(words[0])) return words;
  return /^[\s,.;:!?)\]}、。，！？：；）」』]/.test(words) ? words : ` ${words}`;
}

/** The texts of the pieces as one. */
export const joinSpoken = (texts) => texts.map((text) => String(text || '').trim()).filter(Boolean).reduce((all, text) => all + spacedAfter(all, text), '');

// Common characters that are written only in Simplified Chinese (none that Traditional text uses too, as 里, 台, 干 or 么): one of them in a text says it is in those.
const SIMPLIFIED = new Set('们这个为说时会过对来国吗没样现发电话开关东车两点见应该给让从无气机经实学问题认识难请谢语读写书买长门马鱼龙进远运边达适选资议设证评试诉详误课调谁谈负财责贵费轻载较输辞邮钟钱钢银锁错键镜闭间闹闻队阳阴阵际陆陈险随页顶项顺须顾预领频颜风飞饭饮饿馆驶驾验骑鸟鸡麦黄齐齿当头处优体岁华单卖厂历压厅县参双变号听员响园团图场坏块声壮备复够夹夺奋妇妈娱孙宁宝宠审宫宽宾寻导将尘尝层岛峡币帅师帐带帮广庆庐库庙废异弃张弯弹强归录彦彻径忆忧怀态总恋恼悬惊惧惨惯愿愤懒戏户执扩扫扬扰抚抛抢护报担拟拥拣拨择挂挥损换掷摄摆摇撑敌数斋断旧旷昼显晓暂术杂权条杨极构枪标栏树桥档梦检楼横欢欧残毁毕汇汉汤沟沪泪泻泼泽洁洒浅测济浓涛润涨渐渔湿满滚滞滤滥灭灯灵灾炉炼烂烦烧热爱爷牵状犹独狱猎献玛环珑画畅疗疯痒皱盏盐监盖盘眯睁矫矿码砖础硕确碍礼祸禅离秃种积称稳穷窃窍窜竖竞笔笼筑签简箩篮类粮紧纠红约级纪纬纯纱纲纳纵纷纸纹纺纽线练组细织终绍绑绒结绕绘绝统绢绣绩绪续绳维绵绸综绿缀缓编缘缚缝缠缩缴网罗罚罢羡翘耸联聪肃肠肤肾肿胀胁胆胶脉脏脐脑脸腊腾舰舱艰艳艺节芜苏苹茎荡荣药莱莲获营萧萨蓝虏虑虫虽虾蚀蚁蚂蛮蜗蝇衔补衬袄装裤观规觅视览觉触誉计订讨训讯记讲许论访诀诈诊词译诗诚诞询诫诱诸诺谅谊谋谎谜谣谦谨谱贝贞贡贤败账货质贩贪贫购贮贯贱贴贷贸贺贼贾贿赁赂赃赋赌赎赏赐赔赖赚赛赞赠赡赢赵赶趋跃践踊踪轧轨轩转轮软轰轴轿辅辆辈辉辐辑辖辙辩辫辽迁迈还违连迟迹逊递逻遗邓邝邬邻郑酝酱酿释鉴尽儿亲业严丽举义乌乐习乡亚亿仅仓仪价众伞伟传伤伦伪侠侣侦侧侨俩俭债倾储兑兰兴兹养兽军农冯决况冻净减凑凤凭凯击凿刘则刚创删别刹剂剑剥剧劝务动励劲劳势勋匀区医协卢卫厉厌厕厢叁叙叠叹吕启呐呕呛呜咏咙哑哗哟唤啸喷嘱围圆圣坚坛坝坟坠垄垒垦垫堕墙壳奖奥妆婴婶宪寝寿尔属岂岗岭峦巩帘庄弥恳恶战挡挤柜');

/** Whether a text of Chinese is written in Simplified characters (a text with Japanese kana is not Chinese). */
export function looksSimplified(text) {
  if (/[\u3040-\u30ff]/.test(text)) return false;
  for (const character of String(text || '')) if (SIMPLIFIED.has(character)) return true;
  return false;
}

/** The text in the Traditional characters of Taiwan when it is in Simplified ones; as it is when it is not, or when the dictionary could not be loaded. */
export async function inTaiwanCharacters(text, load = () => import('./voice-traditional.js')) {
  if (!looksSimplified(text)) return text;
  try {
    return (await load()).toTraditional(text);
  } catch (error) {
    console.warn('The dictionary of the Chinese characters could not be loaded.', error);
    return text;
  }
}

/**
 * The words of a recording (16 kHz samples), a piece of a minute at a time, with the transcriber of the way chosen (transcription/stt-clients.js).
 * A piece that fails ends it: what was written down before it is kept (`partial`); when nothing was, the failure is thrown.
 */
export async function wordsOfSamples({ samples, transcriber, language = '', signal } = {}) {
  const texts = [];
  for (const piece of splitAtQuiet(samples)) {
    try {
      texts.push(await transcriber.transcribe({ mimeType: 'audio/wav', data: wavOfSamples(piece) }, { signal, language }));
    } catch (error) {
      if (signal?.aborted || !joinSpoken(texts)) throw error;
      console.warn('A piece of the recording could not be turned into text.', error?.message || error);
      return { text: joinSpoken(texts), partial: true };
    }
  }
  return { text: joinSpoken(texts), partial: false };
}
