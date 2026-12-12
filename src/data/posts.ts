import type { Language } from '../lib/locale';
import { demoMode } from '../lib/section-api';

type Post = {
  slug: string;
  date: string;
  category: '随笔' | '开发笔记';
} & Record<Language, { title: string; paragraphs: string[] }>;

export const posts: Post[] = [
  {
    slug: 'room-for-the-sky', date: '2026-12-08', category: '随笔',
    'zh-CN': {
      title: '给天空留一点位置',
      paragraphs: [
        '整理相册时，我试着把每张图都裁成了方形。两个人站在蓝天下的那张，脸还在正中间，远处的云却只剩下一小片白边。',
        '奇怪的是，最先让我想起夏天的，恰恰是那片被裁掉的云。它在画面最左边，很亮，边缘有点透，像刚刚从窗边望出去时，眼睛还没来得及适应的那几秒。',
        '于是又换回原图。横的就让它横着，长的可以一直垂到下一屏。排列不太整齐，倒是把风也留住了。',
      ],
    },
    en: {
      title: 'Leaving room for the sky',
      paragraphs: [
        'I tried cropping every picture in the gallery to a square. In the one with two figures under a blue sky, both faces stayed neatly in the middle. A distant cloud was reduced to a sliver of white.',
        'That cloud was the part that felt most like summer. Bright and translucent at the edges, it reminded me of the first few seconds of looking outside before my eyes adjust.',
        'I put the originals back. Wide pictures can stay wide and tall ones can spill into the next screen. The rows are a bit uneven, but the breeze is still there.',
      ],
    },
  },
  {
    slug: 'after-a-swipe', date: '2026-09-16', category: '开发笔记',
    'zh-CN': {
      title: '松开手指之后，轮播还收到了一个点击',
      paragraphs: [
        '一张卡片既可以点开，也可以向上拖动。用鼠标慢慢试，这两件事很好区分。换到手机上，偶尔刚翻到下一张，页面就跟着跳走了。',
        '把事件按顺序记下来，问题就清楚了。抬起手指时，拖动状态先被清空，紧跟着到来的点击找不到这次拖动的记录，于是顺利打开了链接。',
        '现在只在下一次按下时清空移动记录。键盘触发的点击则单独放行。一个很小的改动，最合适的测试方式也是把鼠标放下，拿起手机，随意地划几下。',
      ],
    },
    en: {
      title: 'The click that came after a swipe',
      paragraphs: [
        'A card can open on a tap or move on a swipe. It was easy to tell the two apart with a mouse. On a phone, a swipe would occasionally open a page just as the next card arrived.',
        'Logging the events in order showed why. Lifting a finger cleared the drag state. By the time the click arrived, there was no record of movement to stop the link from opening.',
        'Now the record lasts until the next press. Keyboard activation gets a separate pass. The best test for this small change was to set the mouse aside, pick up a phone and flick through the cards without thinking.',
      ],
    },
  },
  {
    slug: 'light-in-a-corner', date: '2026-04-21', category: '随笔',
    'zh-CN': {
      title: '房间一角，下午四点',
      paragraphs: [
        '窗台上放了一小盆花。下午四点左右，墙上先出现一片斜斜的亮色，过十几分钟才照到花盆。',
        '原本想等花被照亮再画，结果那一小片光走得太快。等我调完颜色，墙又恢复了原先的样子。画纸上只来得及添一笔橙色。',
        '第二天还是四点，我提前把颜色调好。那天是阴天。',
      ],
    },
    en: {
      title: 'A corner of the room at four',
      paragraphs: [
        'There is a small pot of flowers on the sill. At about four, a patch of light falls across the wall. It takes another fifteen minutes to reach the pot.',
        'I was waiting for the flowers to light up before painting them. By the time I had mixed my colors the patch had moved on. I got one stroke of orange onto the page.',
        'The next day I had the paint ready before four. It was cloudy.',
      ],
    },
  },
  {
    slug: 'a-paper-plane', date: '2025-11-02', category: '开发笔记',
    'zh-CN': {
      title: '在旅行页试飞一架小飞机',
      paragraphs: [
        '第一版飞行场景里，飞机每次都准确穿过画面中心。看了几轮，记住了飞机的轨迹，却没看清一张图。',
        '后来把图片一左一右错开，在两张横图之间插入一张竖图。飞机靠近时，视线会先落在远处，接着才看见近处那张图的细节。',
        '调试时我会把动画停在任意一帧。要是这一帧也像一张想保存的明信片，下一次起飞就可以晚一点。',
      ],
    },
    en: {
      title: 'Test flights on the travel page',
      paragraphs: [
        'In the first version the plane went straight through the middle every time. After a few loops I knew its route by heart and could barely remember a single picture.',
        'I staggered the images left and right and put a portrait between two landscapes. As the plane approaches, the eye settles in the distance before picking out details nearby.',
        'When testing I pause the flight at random. If a still frame looks like a postcard worth keeping, the next takeoff can wait a little longer.',
      ],
    },
  },
  {
    slug: 'pencil-lines', date: '2025-07-12', category: '随笔',
    'zh-CN': {
      title: '铅笔线没有擦干净',
      paragraphs: [
        '放大一张喜欢的手稿，发现发梢旁边还有一条很浅的线。它往另一个方向弯了一点，和最后落下的那一笔差了不到半厘米。',
        '我在纸上试着沿两条线各画一次。第一条像是刚跑完步，第二条像是站在风里。原来犹豫一下，也会在纸上留下两种天气。',
      ],
    },
    en: {
      title: 'The pencil line left behind',
      paragraphs: [
        'I zoomed into a favorite sketch and found a faint pencil mark beside a lock of hair. It curved the other way, less than half a centimeter from the final stroke.',
        'I traced both lines on paper. In one drawing the figure had just finished running. In the other she was standing in the wind. A moment of hesitation had left two kinds of weather on the page.',
      ],
    },
  },
  {
    slug: 'two-languages', date: '2025-03-09', category: '开发笔记',
    'zh-CN': {
      title: '两种语言，同一个书签',
      paragraphs: [
        '试着把一篇文章的英文版发给朋友，才发现复制出来的链接和中文版完全一样。语言存在浏览器里，离开这台电脑就丢了。',
        '于是给英文页面加了一层路径。文章的短名字不变，切换时只增减末尾的 /en/。这样即使把书签放在另一台设备上，打开的也还是当初读到的那个版本。',
      ],
    },
    en: {
      title: 'Two languages, one bookmark',
      paragraphs: [
        'I tried sending a friend the English version of a post and noticed the link was identical to the Chinese one. The language lived in the browser and never left my computer.',
        'Now English URLs end in /en/. The short name of the article stays the same when I switch languages. The bookmark opens the version I was reading, even on another device.',
      ],
    },
  },
];

export function readingMinutes(post: Post, locale: Language) {
  const text = post[locale].paragraphs.join(' ');
  return Math.ceil(locale === 'en' ? text.split(/\s+/).length / 220 : text.length / 350);
}

export const postPaths = () => demoMode
  ? posts.map(post => ({ params: { slug: post.slug }, props: { post } }))
  : [{ params: { slug: 'read' }, props: { post: undefined } }];
