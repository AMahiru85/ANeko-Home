export const PROJECTS = [
  { title: '博客', path: '/blog' },
  { title: '相册', path: '/gallery' },
  { title: '云盘', path: '/drive' },
  { title: '邮箱', path: '/mail' },
] as const;

export type ProjectPath = typeof PROJECTS[number]['path'];

export function projectIndexForPath(path = '') {
  return PROJECTS.findIndex(project => path.startsWith(`${project.path}/`));
}

export function wrapProjectIndex(index: number) {
  return ((index % PROJECTS.length) + PROJECTS.length) % PROJECTS.length;
}
