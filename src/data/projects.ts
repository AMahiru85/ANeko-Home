export type Project = {
  title: string;
  desktopVideo: string;
  mobileVideo: string;
};

export const PROJECTS: readonly Project[] = [
  {
    title: 'Lightship',
    desktopVideo: '/videos/lightship-01.mp4',
    mobileVideo: '/videos/lightship-01-mobile.mp4',
  },
  {
    title: 'Coercive Control',
    desktopVideo: '/videos/coercive-control-01.mp4',
    mobileVideo: '/videos/coercive-control-01-mobile.mp4',
  },
  {
    title: 'McAlpine',
    desktopVideo: '/videos/mcalpine-01.mp4',
    mobileVideo: '/videos/mcalpine-01-mobile.mp4',
  },
  {
    title: 'Candiac',
    desktopVideo: '/videos/candiac-01.mp4',
    mobileVideo: '/videos/candiac-01-mobile.mp4',
  },
];

export function getProjectVideoSource(project: Project, isMobile: boolean) {
  return isMobile && project.mobileVideo.trim() ? project.mobileVideo : project.desktopVideo;
}

export function wrapProjectIndex(index: number, count: number) {
  return ((index % count) + count) % count;
}
