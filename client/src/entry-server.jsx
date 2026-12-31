import { renderToString } from 'react-dom/server';
import { StaticRouter, useRoutes } from 'react-router-dom';
import { routes } from './routes';

const Page = () => useRoutes(routes);

export function render(path) {
  globalThis.__pageSEO = undefined;
  const html = renderToString(<StaticRouter location={path}><Page /></StaticRouter>);
  return { html, seo: globalThis.__pageSEO };
}
