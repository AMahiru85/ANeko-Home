import type { Language } from '../lib/locale';

export const labels = ['插画', '站点', '日常'] as const;
type Sample = {
  sender: string;
  address: string;
  date: string;
  label: typeof labels[number];
  unread?: boolean;
  starred?: boolean;
} & Record<Language, { subject: string; body: string }>;

// Fictional correspondence only. This site ships its data as public static files.
export const demoMail: Sample[] = [
  {
    sender: 'Lin Xia', address: 'lin@example.com', date: '2026-12-12T10:24', label: '插画', starred: true,
    'zh-CN': {
      subject: '冬日画集的最后一页',
      body: 'ANeko，早上好！\n\n昨天试印的那一册到了。摊开来看，蓝天那张横图放在跨页刚刚好，书脊正好落在两个人中间。\n\n最后一页还空着。我想放一张铅笔草稿，旁边留一点白，给收到画集的人写下自己的名字。你觉得选哪一张好？\n\n小夏',
    },
    en: {
      subject: 'The last page of our winter sketchbook',
      body: 'Morning, ANeko!\n\nThe proof arrived yesterday. The wide illustration with the blue sky fits perfectly across two pages. The spine falls right between the two figures.\n\nThe last page is still blank. I’d like to add a pencil drawing and leave a little space for the reader to write their name. Which sketch would you pick?\n\nXia',
    },
  },
  {
    sender: 'Sora Mori', address: 'sora@example.com', date: '2026-12-11T18:40', label: '日常', unread: true,
    'zh-CN': { subject: '周末去旧书店吗？', body: '嗨，ANeko，\n\n车站附近的旧书店这个周末要办小型书展。二楼有几本绝版的画册，还能现场做书签。\n\n我打算下午两点到，在老地方等你？\n\nSora' },
    en: { subject: 'Bookshop this weekend?', body: 'Hi ANeko,\n\nThe old bookshop near the station is having a small fair this weekend. They have a few out-of-print art books upstairs and a table for making bookmarks.\n\nI’ll be there at two. Meet you at our usual spot?\n\nSora' },
  },
  {
    sender: 'Yuki Ito', address: 'yuki@example.com', date: '2026-12-10T15:12', label: '站点', unread: true,
    'zh-CN': { subject: '相册在手机上的阅读顺序', body: 'ANeko，\n\n刚才在手机上翻了相册。那几张人物手稿并排放的时候，像一本摊开的速写簿。\n\n能把同一组人物的两张草稿也放在一起吗？想看看发型从第一版到最后一版的变化。\n\nYuki' },
    en: { subject: 'Gallery order on mobile', body: 'ANeko,\n\nI just looked through the gallery on my phone. The portraits side by side look like an open sketchbook.\n\nCould we put both drawings of the same character together? I’d love to see how the hairstyle changed.\n\nYuki' },
  },
  {
    sender: 'Ren Chen', address: 'ren@example.com', date: '2026-12-08T09:05', label: '插画',
    'zh-CN': { subject: '关于封面用纸', body: '早！\n\n把两种纸样放在窗边看过了。暖白色那张让橙色更柔和，纯白的更适合蓝色。两张我都带来了，下午见面的时候一起选吧。\n\nRen' },
    en: { subject: 'Paper for the cover', body: 'Morning!\n\nI checked both samples in daylight. The warmer stock softens the orange tones. The bright white works better for blue. I have both with me so we can choose this afternoon.\n\nRen' },
  },
  {
    sender: 'Mika Ono', address: 'mika@example.com', date: '2026-12-06T12:58', label: '日常', starred: true,
    'zh-CN': { subject: '寄来的明信片收到了', body: '明信片今天到了！\n\n邮戳刚好盖在小飞机旁边，看起来像是它绕着地球飞了一圈。我把它夹进了正在读的那本书。\n\n谢谢你，ANeko。\n\nMika' },
    en: { subject: 'Your postcard arrived', body: 'It came today!\n\nThe postmark landed next to the little plane. It looks as though the plane flew a lap around the world. I tucked it into the book I’m reading.\n\nThanks, ANeko.\n\nMika' },
  },
  {
    sender: 'Kai Yu', address: 'kai@example.com', date: '2026-12-03T20:31', label: '站点',
    'zh-CN': { subject: '那篇关于轮播的笔记', body: 'ANeko，你好，\n\n今天在自己的项目里也碰到了拖动后误点的问题。翻到你的开发笔记，试着把手指离开后的事件顺序写下来，总算找到了原因。\n\n谢谢分享！\n\nKai' },
    en: { subject: 'Your carousel notes', body: 'Hello ANeko,\n\nI ran into the same stray click after a drag in my own project. After reading your post I wrote down the event sequence and finally found the cause.\n\nThanks for sharing!\n\nKai' },
  },
];
