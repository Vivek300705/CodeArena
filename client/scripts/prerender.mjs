// Runs after `vite build`. Writes real HTML and Markdown for every page in sitemap.xml,
// a 404.html, and an empty app shell for the pages that only work in the browser.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createServer } from 'vite';

const SITE = 'https://codearena.sbs';
const APP_ONLY = ['app', 'dashboard', 'history', 'admin', 'duel', 'forgot-password'];

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const write = async (path, body) => {
  await mkdir(dirname(`dist/${path}`), { recursive: true });
  await writeFile(`dist/${path}`, body);
};

// shortcut: handles only the tags our own pages use, switch to a library if pages gain tables or code blocks
function toMarkdown(html) {
  return html
    .replace(/<(style|script|svg)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/g, (_, n, t) => `\n\n${'#'.repeat(n)} ${t.replace(/<[^>]+>/g, '').trim()}\n\n`)
    .replace(/<a\b[^>]*?href="([^"#]+)"[^>]*>([\s\S]*?)<\/a>/g, (_, url, t) => {
      const label = t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      return label ? ` [${label.replace(/[[\]]/g, '').trim()}](${new URL(url, SITE)}) ` : '';
    })
    .replace(/<li\b[^>]*>/g, '\n- ')
    .replace(/<br\s*\/?>|<\/?(p|div|section|ul|ol|button|label)\b[^>]*>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/^-\n+/gm, '- ').replace(/\n{2,}/g, '\n\n').trim() + '\n';
}

const shell = await readFile('dist/index.html', 'utf8');
const sitemap = await readFile('dist/sitemap.xml', 'utf8');
const paths = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => new URL(m[1]).pathname);

const vite = await createServer({ mode: 'production', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false } });
try {
  const { render } = await vite.ssrLoadModule('/src/entry-server.jsx');

  const buildPage = (path, head = '') => {
    const { html, seo } = render(path);
    assert.equal(html.match(/<h1\b/g)?.length, 1, `${path} must have exactly one h1`);
    const title = escapeHtml(seo.title);
    const description = escapeHtml(seo.description);
    const page = shell
      .replace(/<title>.*?<\/title>/, () => `<title>${title}</title>`)
      .replace(/(<meta (?:name|property)="(?:og:|twitter:)?title" content=")[^"]*/g, (_, m) => m + title)
      .replace(/(<meta (?:name|property)="(?:og:|twitter:)?description" content=")[^"]*/g, (_, m) => m + description)
      .replace(/(<meta property="(?:og|twitter):url" content=")[^"]*/g, (_, m) => m + SITE + path)
      .replace(/\s*<link rel="canonical"[^>]*>/, () => head)
      .replace('<div id="root"></div>', () => `<div id="root">${html}</div>`);
    assert.ok(page.includes(html), 'dist/index.html has no empty #root to fill');
    return { page, seo, markdown: toMarkdown(html.match(/<main\b[^>]*>([\s\S]*)<\/main>/)[1]) };
  };

  const index = [];
  for (const path of paths) {
    const name = path === '/' ? 'index' : path.slice(1);
    const { page, seo, markdown } = buildPage(path, `
    <link rel="canonical" href="${SITE}${path}" />
    <link rel="alternate" type="text/markdown" href="${SITE}/${name}.md" />`);
    await write(path === '/' ? 'index.html' : `${name}/index.html`, page);
    await write(`${name}.md`, markdown);
    index.push(`- [${seo.title}](${SITE}/${name}.md): ${seo.description}`);
  }

  await write('404.html', buildPage('/page-not-found').page);
  await write('llms.txt', `# CodeArena\n\n> Real-time 1v1 coding battles and algorithm practice.\n\n## Pages\n\n${index.join('\n')}\n`);

  // These depend on login or a URL id. The shell must not claim the home page's address.
  const appShell = shell.replace(/\s*<link rel="canonical"[^>]*>/, '');
  for (const name of APP_ONLY) await write(name === 'app' ? 'app.html' : `${name}/index.html`, appShell);

  console.log(`Prerendered ${paths.length} pages, 404.html and ${APP_ONLY.length} app shells`);
} finally {
  await vite.close();
}
