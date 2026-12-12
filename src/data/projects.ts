export type Project = {
  readonly title: string;
  readonly path: string;
  readonly desktopVideo: string;
  readonly mobileVideo: string;
};

export const PROJECTS: readonly Project[] = [
  {
    title: '博客',
    path: '/blog',
    desktopVideo: '/videos/lightship-01.mp4',
    mobileVideo: '/videos/lightship-01-mobile.mp4',
  },
  {
    title: '相册',
    path: '/gallery',
    desktopVideo: '/videos/coercive-control-01.mp4',
    mobileVideo: '/videos/coercive-control-01-mobile.mp4',
  },
  {
    title: '云盘',
    path: '/drive',
    desktopVideo: '/videos/mcalpine-01.mp4',
    mobileVideo: '/videos/mcalpine-01-mobile.mp4',
  },
  {
    title: '邮箱',
    path: '/mail',
    desktopVideo: '/videos/candiac-01.mp4',
    mobileVideo: '/videos/candiac-01-mobile.mp4',
  },
];

export function getProjectVideoSource(project: Project, isMobile: boolean) {
  return isMobile && project.mobileVideo.trim() ? project.mobileVideo : project.desktopVideo;
}

export function wrapProjectIndex(index: number, projectCount: number) {
  return ((index % projectCount) + projectCount) % projectCount;
}
