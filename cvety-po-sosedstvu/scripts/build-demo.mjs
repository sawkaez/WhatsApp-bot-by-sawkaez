// Собирает весь сайт в один файл demo/cvety-po-sosedstvu.html, который открывается без сервера.
// Запуск: npm run build:demo
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const inline = (code) => code.replaceAll('</script', '<\\/script').replaceAll('</style', '<\\/style');

export async function buildDemo() {
  const bundle = await build({
    entryPoints: [path.join(root, 'demo/main.js')],
    bundle: true, format: 'iife', platform: 'browser', target: 'es2020', minify: true, write: false, charset: 'utf8', legalComments: 'none',
  });
  // шрифт вкладываем прямо в файл
  const font = (m, file) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(root, 'public/fonts', file)).toString('base64')})`;
  const css = read('public/style.css').replace(/url\("?fonts\/([\w.-]+)"?\)/g, font) + `
.demo-note { margin: 2rem 0 0; color: var(--muted); font-size: 0.85rem; text-align: center; }
`;
  const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Цветы по соседству</title>
<style>
${inline(css)}</style>
</head>
<body>
<noscript><p style="padding:1rem">Чтобы открыть эту демонстрацию, включите JavaScript в браузере.</p></noscript>
<script>
${inline(read('public/app.js'))}</script>
<script>
${inline(bundle.outputFiles[0].text)}</script>
</body>
</html>
`;
  const out = path.join(root, 'demo/cvety-po-sosedstvu.html');
  fs.writeFileSync(out, html);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = await buildDemo();
  console.log(`${path.relative(process.cwd(), out)} — ${Math.round(fs.statSync(out).size / 1024)} КБ`);
}
