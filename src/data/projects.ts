export const PROJECTS = [
  { title: '博客', path: '/blog', video: 'lightship-01' },
  { title: '相册', path: '/gallery', video: 'coercive-control-01' },
  { title: '云盘', path: '/drive', video: 'mcalpine-01' },
  { title: '邮箱', path: '/mail', video: 'candiac-01' },
] as const;

export function getProjectVideoSource(project: typeof PROJECTS[number], isMobile: boolean) {
  return `/videos/${project.video}${isMobile ? '-mobile' : ''}.mp4`;
}

export function projectIndexForPath(path = '') {
  return PROJECTS.findIndex(project => path.startsWith(`${project.path}/`));
}

export function wrapProjectIndex(index: number) {
  return ((index % PROJECTS.length) + PROJECTS.length) % PROJECTS.length;
}
