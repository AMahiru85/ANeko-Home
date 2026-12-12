import type { Language } from '../lib/locale';

export const collections = ['彩色插画', '人物手稿', '黑白漫画'] as const;
type Collection = typeof collections[number];

function picture(id: string, width: number, height: number, collection: Collection, zh: string, en: string) {
  const title: Record<Language, string> = { 'zh-CN': zh, en };
  return { src: `/images/travel/${id}.jpg`, width, height, collection, title };
}

// Only the public illustrations listed here are included in the gallery and drive.
export const pictures = [
  picture('a70fb1', 1680, 1200, '彩色插画', '蓝天下的两个人', 'Two under a blue sky'),
  picture('d03c85', 855, 1300, '黑白漫画', '烛光与蛋糕', 'Candlelight and cake'),
  picture('97417e', 853, 1300, '人物手稿', '草莓与缎带', 'Strawberries and ribbons'),
  picture('30477e', 1451, 1785, '彩色插画', '橙色生日会', 'Birthday in orange'),
  picture('263fd7', 1080, 1512, '人物手稿', '白裙习作', 'White dress study'),
  picture('1afe9f', 2541, 1440, '彩色插画', '晚餐的暖光', 'Dinner by candlelight'),
  picture('71efee', 856, 1300, '人物手稿', '黑色蝴蝶结', 'Black bow'),
  picture('50b73d', 1680, 1200, '彩色插画', '夏日蓝调', 'Summer blues'),
  picture('85daf0', 840, 1200, '黑白漫画', '迎风的侧影', 'In the wind'),
  picture('403226', 855, 1300, '人物手稿', '水色外套', 'The blue cardigan'),
  picture('6ca1bb', 1333, 750, '彩色插画', '房间一角', 'A corner of the room'),
  picture('d8fecb', 845, 1300, '人物手稿', '两种发型', 'Two hairstyles'),
  picture('244100', 840, 1200, '黑白漫画', '云下的草地', 'Grass beneath the clouds'),
];

export type Picture = ReturnType<typeof picture>;
