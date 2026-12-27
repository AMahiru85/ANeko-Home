export const PROJECT = {
  blog: { title: '博客', path: '/blog' },
  gallery: { title: '相册', path: '/gallery' },
  drive: { title: '云盘', path: '/drive' },
  mail: { title: '邮箱', path: '/mail' },
} as const;

export const PROJECTS = Object.values(PROJECT);
export type ProjectPath = (typeof PROJECTS)[number]['path'];

export function projectIndex(path = '') {
  return PROJECTS.findIndex(project => path.startsWith(project.path + '/'));
}
