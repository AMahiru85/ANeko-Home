export const PROJECT = {
  drive: { title: '云盘', path: '/drive' },
  blog: { title: '博客', path: '/blog' },
  gallery: { title: '相册', path: '/gallery' },
  mail: { title: '邮箱', path: '/mail' },
} as const;

export const PROJECTS = Object.values(PROJECT);
export type ProjectPath = (typeof PROJECTS)[number]['path'];

export function projectIndex(path = '') {
  return PROJECTS.findIndex(project => path.startsWith(project.path + '/'));
}
