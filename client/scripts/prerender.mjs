// Runs after `vite build`. Writes real HTML and Markdown for every page in sitemap.xml and
// every problem in the API (which it also adds to the sitemap),
// a 404.html, and an app shell for the pages that need a login or a URL id.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createServer, loadEnv } from 'vite';

const SITE = 'https://codearena.sbs';
// What visitors and crawlers see before the app takes over. Without text, Google treats these as copies of each other.
const LOGIN_ONLY = {
  duel: ['Duel Arena', 'Challenge a friend to a live 1v1 coding battle: three problems, one hour, and the highest score wins.'],
  dashboard: ['Your Dashboard', 'See your solved problems, recent submissions and battle record.'],
  history: ['Submission History', 'Look back at every solution you have submitted and its result.'],
  admin: ['Admin', 'Manage the problems on CodeArena.'],
};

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
    .replace(/<sup\b[^>]*>/g, '^').replace(/<\/?code\b[^>]*>/g, '`').replace(/<\/?strong\b[^>]*>/g, '**') // 10<sup>4</sup> must not become 104
    .replace(/<br\s*\/?>|<\/?(p|div|section|ul|ol|button|label)\b[^>]*>/g, '\n')
    .replace(/<\/(span|option)>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/^-\n+/gm, '- ').replace(/\n{2,}/g, '\n\n').trim() + '\n';
}

const shell = await readFile('dist/index.html', 'utf8');
const sitemap = await readFile('dist/sitemap.xml', 'utf8');
const pages = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => ({ path: new URL(m[1]).pathname }));
pages.push({ path: '/forgot-password' }); // linked from the login page, but not worth a sitemap entry

async function fetchProblems() {
  const api = loadEnv('production', process.cwd(), 'VITE_').VITE_API_URL || 'http://localhost:8000';
  for (let attempt = 1; ; attempt++) {
    try {
      // The free API sleeps when idle and needs about a minute to wake up.
      const res = await fetch(`${api}/api/problems?limit=1000&full=true`, { signal: AbortSignal.timeout(90_000) });
      assert.ok(res.ok, `API answered ${res.status}`);
      const { problems, total } = await res.json();
      assert.ok(total > 0 && problems.length === total, `API sent ${problems.length} of ${total} problems`);
      assert.ok(problems.every((p) => p.title && p.description), 'API sent problems without a description');
      return problems;
    } catch (error) {
      // On Render a failed build keeps the current site up, which beats publishing without the problem pages.
      if (process.env.RENDER && attempt === 3) throw error;
      if (!process.env.RENDER) {
        console.warn(`Skipping problem pages: ${error.message}`);
        return [];
      }
      await new Promise((resolve) => setTimeout(resolve, 10_000));
    }
  }
}

const problems = await fetchProblems();
if (problems.length) {
  pages.find((p) => p.path === '/problems').state = { problems };
  pages.push(...problems.map((problem) => ({ path: `/problems/${problem._id}`, state: { problem } })));
  const urls = problems.map((p) => `  <url>\n    <loc>${SITE}/problems/${p._id}</loc>\n${p.updatedAt ? `    <lastmod>${p.updatedAt.slice(0, 10)}</lastmod>\n` : ''}  </url>\n`);
  await write('sitemap.xml', sitemap.replace('</urlset>', () => `${urls.join('')}</urlset>`));
}

const vite = await createServer({
  mode: 'production',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false },
  ssr: { noExternal: [/^@monaco-editor\//] }, // Node would load its CommonJS build, which breaks the default import
});
try {
  const { render } = await vite.ssrLoadModule('/src/entry-server.jsx');

  const setMeta = (html, seo, path) => {
    const title = escapeHtml(seo.title);
    const description = escapeHtml(seo.description);
    return html
      .replace(/<title>.*?<\/title>/, () => `<title>${title}</title>`)
      .replace(/(<meta (?:name|property)="(?:og:|twitter:)?title" content=")[^"]*/g, (_, m) => m + title)
      .replace(/(<meta (?:name|property)="(?:og:|twitter:)?description" content=")[^"]*/g, (_, m) => m + description)
      .replace(/(<meta property="(?:og|twitter):url" content=")[^"]*/g, (_, m) => m + SITE + path);
  };

  const buildPage = (path, head = '', state) => {
    const { html, seo } = render(path, state);
    assert.equal(html.match(/<h1\b/g)?.length, 1, `${path} must have exactly one h1`);
    const levels = [...html.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
    assert.ok(levels.every((n, i) => n <= (levels[i - 1] ?? 0) + 1), `${path} skips a heading level: ${levels}`);
    const page = setMeta(shell, seo, path)
      .replace(/\s*<link rel="canonical"[^>]*>/, () => head)
      .replace('<div id="root"></div>', () => `<div id="root">${html}</div>`);
    assert.ok(page.includes(html), 'dist/index.html has no empty #root to fill');
    return { page, seo, markdown: toMarkdown(html.match(/<main\b[^>]*>([\s\S]*)<\/main>/)[1]) };
  };

  const index = [];
  for (const { path, state } of pages) {
    const name = path === '/' ? 'index' : path.slice(1);
    const { page, seo, markdown } = buildPage(path, `
    <link rel="canonical" href="${SITE}${path}" />
    <link rel="alternate" type="text/markdown" href="${SITE}/${name}.md" />`, state);
    await write(path === '/' ? 'index.html' : `${name}/index.html`, page);
    await write(`${name}.md`, markdown);
    index.push(`- [${seo.title}](${SITE}/${name}.md): ${seo.description.replace(/\s+/g, ' ')}`);
  }

  await write('404.html', buildPage('/page-not-found').page);
  await write('llms.txt', `# CodeArena\n\n> Real-time 1v1 coding battles and algorithm practice.\n\n## Pages\n\n${index.join('\n')}\n`);

  // These depend on login or a URL id, so they stay out of search and must not claim the home page's address.
  const appShell = shell.replace(/\s*<link rel="canonical"[^>]*>/, '\n    <meta name="robots" content="noindex" />');
  await write('app.html', appShell);
  for (const [name, [heading, description]] of Object.entries(LOGIN_ONLY)) {
    const body = `<main style="max-width:40rem;margin:0 auto;padding:8rem 1.5rem;text-align:center"><h1>${heading}</h1><p>${description}</p><p><a href="/login">Log in</a> or <a href="/register">create a free account</a> to continue.</p></main>`;
    await write(`${name}/index.html`, setMeta(appShell, { title: `${heading} | CodeArena`, description }, `/${name}`)
      .replace('<div id="root"></div>', () => `<div id="root">${body}</div>`));
  }

  console.log(`Prerendered ${pages.length} pages (${problems.length} problems), 404.html and ${Object.keys(LOGIN_ONLY).length + 1} app shells`);
} finally {
  await vite.close();
}
