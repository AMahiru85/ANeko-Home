type Env = { ASSETS: { fetch(request: Request): Promise<Response> } };

export default {
  fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    if (url.pathname === '/admin') {
      url.pathname = '/admin/';
      return Response.redirect(url, 308);
    }
    return env.ASSETS.fetch(request);
  },
};
