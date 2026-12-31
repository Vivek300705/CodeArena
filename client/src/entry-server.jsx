import { renderToString } from 'react-dom/server';
import { StaticRouter, useRoutes } from 'react-router-dom';
import { routes } from './routes';

const Page = () => useRoutes(routes);

export function render(pathname, state) {
  globalThis.__pageSEO = undefined;
  const html = renderToString(<StaticRouter location={{ pathname, state }}><Page /></StaticRouter>);
  return { html, seo: globalThis.__pageSEO };
}
