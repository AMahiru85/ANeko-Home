export const AUTHOR_ROUTE_CHANGE_EVENT = 'aneko:author-route';

declare global {
  interface WindowEventMap {
    [AUTHOR_ROUTE_CHANGE_EVENT]: CustomEvent<{ pathname: string }>;
  }
}
