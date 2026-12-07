import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import MarkdownIt from 'markdown-it';

const source = new URL('../content/docs/', import.meta.url);
const output = new URL('../dist/docs/', import.meta.url);
const editor = 'https://keyskin.work/demo/';
const groups = [
  ['开始使用', [['index', '认识 KeySkin'], ['getting-started', '快速上手'], ['workspace', '界面总览'], ['modules', '按模块配置一套皮肤']]],
  ['编辑工作流', [['layers', '图层预览与编辑'], ['mobile', '移动端操作'], ['preview', '画布与交互预览'], ['editing', '编辑布局与按键'], ['resources', '图片、样式与音效'], ['animation', '动效、粒子与绑定'], ['source', '源文件与代码编辑']]],
  ['进阶与发布', [['tools', '批量工具与偏好设置'], ['ai', 'AI 设计与隐私'], ['formats', '皮肤格式与兼容性'], ['exporting', '保存与导出']]],
  ['按功能查找', [['examples', '配置案例']]],
  ['参考', [['shortcuts', '快捷键与手势'], ['faq', '常见问题']]],
];
const pages = groups.flatMap(([, items]) => items);
const href = (name) => name === 'index' ? './' : `${name}.html`;
const md = new MarkdownIt();
const escape = md.utils.escapeHtml;
const renderImage = md.renderer.rules.image;
const sourceAssets = '../../dist/assets/';
const publishedAsset = (src) => src.replace(sourceAssets, '../assets/');
const portraitShot = (src) => /\/(?:layers-)?mobile-[^/]+\.webp$/.test(src);

md.renderer.rules.image = (tokens, index, options, env, self) => {
  const image = tokens[index];
  const src = image.attrGet('src');
  if (src?.startsWith(sourceAssets)) {
    image.attrSet('src', publishedAsset(src));
    const [width, height] = portraitShot(src) ? [390, 844] : src.endsWith('/export-log.webp') ? [750, 596] : [1280, 800];
    image.attrSet('width', String(width));
    image.attrSet('height', String(height));
  }
  image.attrSet('decoding', 'async');
  if (env.images++ > 0) image.attrSet('loading', 'lazy');
  else if (env.overview) image.attrSet('fetchpriority', 'high');
  return renderImage(tokens, index, options, env, self);
};

function renderArticle(name, text) {
  const env = { images: 0, overview: name === 'index' };
  const tokens = md.parse(text, env);
  const sections = [];
  for (const [index, token] of tokens.entries()) {
    if (token.type === 'heading_open' && ['h2', 'h3'].includes(token.tag)) {
      const title = tokens[index + 1].content;
      const id = title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
      token.attrSet('id', id);
      if (token.tag === 'h2') sections.push([id, title]);
    }
    if (token.type === 'inline') {
      for (const child of token.children.filter(({ type }) => type === 'link_open')) {
        const link = child.attrGet('href');
        const match = link?.match(/^([a-z-]+)\.md(#[^\s]+)?$/);
        if (match) child.attrSet('href', href(match[1]) + (match[2] ?? ''));
        else if (link?.startsWith(sourceAssets) && !link.endsWith('.gif')) child.attrSet('href', publishedAsset(link));
      }
    }
    if (token.type !== 'inline' || tokens[index - 1].type !== 'paragraph_open') continue;
    const [first, label, end] = token.children;
    const gif = first?.type === 'link_open' ? first.attrGet('href') : null;
    if (gif?.startsWith(sourceAssets) && gif.endsWith('.gif') && label?.type === 'text' && end?.type === 'link_close' && token.children.length === 3) {
      const title = escape(label.content);
      tokens[index - 1].hidden = true;
      tokens[index + 1].hidden = true;
      token.type = 'html_block';
      token.content = `<details class="docs-gif">
  <summary><span class="docs-play" aria-hidden="true"></span><span><strong>${title}</strong><small>GIF 演示 · 点击展开或收起</small></span></summary>
  <img src="${escape(publishedAsset(gif))}" alt="操作动图：${title}" loading="lazy" decoding="async">
</details>\n`;
    } else if (first?.type === 'image' && token.children.length === 1) {
      const image = first;
      const caption = image.attrGet('title');
      const img = md.renderer.renderInline(token.children, md.options, env);
      const address = escape(image.attrGet('src'));
      tokens[index - 1].hidden = true;
      tokens[index + 1].hidden = true;
      token.type = 'html_block';
      const portrait = portraitShot(image.attrGet('src'));
      token.content = `<figure class="docs-shot${portrait ? ' docs-shot-portrait' : ''}">
  <div class="docs-shot-bar" aria-hidden="true"><i></i><i></i><i></i><span>KEYSKIN / WORKSPACE</span></div>
  <a class="docs-shot-link" href="${address}" target="_blank" rel="noopener" aria-label="在新标签页查看原图：${escape(caption || image.content)}">${img}<span aria-hidden="true">↗</span></a>
  ${caption ? `<figcaption>${escape(caption)}</figcaption>` : ''}
</figure>\n`;
    }
  }
  return { article: md.renderer.render(tokens, md.options, env), sections };
}

function chapterLink([name, title], current) {
  return `<a href="${href(name)}"${name === current ? ' aria-current="page"' : ''}>${title}</a>`;
}

function turnLink(page, previous = false) {
  if (!page) return '';
  return `<a href="${href(page[0])}"${previous ? ' class="previous"' : ''}><small>${previous ? '上一篇' : '下一篇'}</small><strong>${page[1]} <span aria-hidden="true">${previous ? '←' : '→'}</span></strong></a>`;
}

function layout([name, title], index) {
  const { article, sections } = renderArticle(name, readFileSync(new URL(`${name}.md`, source), 'utf8'));
  const menu = groups.map(([label, items]) => `
    <div class="docs-menu-group">
      <p>${label}</p>
      ${items.map(item => chapterLink(item, name)).join('\n      ')}
    </div>`).join('');
  const toc = sections.map(([id, heading]) => `<li><a href="#${id}">${escape(heading)}</a></li>`).join('\n');
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="键设 KeySkin 使用文档：覆盖各工作区、皮肤格式、移动端与快捷键，从模板上手到编辑和导出。">
  <title>${title} · 键设 KeySkin 文档</title>
  <link rel="icon" href="../assets/favicon.png">
  <link rel="stylesheet" href="../site.css">
  <link rel="stylesheet" href="docs.css">
</head>
<body class="docs">
  <a class="docs-skip" href="#article">跳到正文</a>
  <header class="docs-header">
    <div class="docs-header-inner">
      <a class="brand docs-brand" href="../" aria-label="键设 KeySkin 官网"><img src="../assets/app-icon.png" alt="" width="34" height="34"><span>键设 <b>KeySkin</b></span></a>
      <a class="docs-header-label" href="./">文档</a>
      <div class="docs-header-actions">
        <a class="docs-home" href="examples.html">配置案例</a>
        <a class="docs-home" href="shortcuts.html">快捷键</a>
        <a class="docs-home" href="../">返回官网</a>
        <a class="docs-open" href="${editor}">打开编辑器 <span aria-hidden="true">↗</span></a>
      </div>
    </div>
  </header>
  <div class="docs-layout">
    <nav class="docs-sidebar" aria-label="文档章节">
      <p class="docs-kicker"><span aria-hidden="true"></span>使用手册</p>${menu}
    </nav>
    <details class="docs-mobile-menu">
      <summary>文档导航 <span>${title}</span></summary>
      <nav aria-label="文档章节">${menu}</nav>
    </details>
    <main class="docs-main" id="article" tabindex="-1">
      <div class="docs-breadcrumb"><a href="./">使用文档</a><span aria-hidden="true">/</span><span>${name === 'index' ? '概览' : title}</span></div>
      <details class="docs-mobile-toc"><summary>在此页面</summary><ul>${toc}</ul></details>
      <article class="docs-prose">
${article}      </article>
      <nav class="docs-turn" aria-label="上一篇与下一篇">${turnLink(pages[index - 1], true)}${turnLink(pages[index + 1])}</nav>
      <footer class="docs-footer"><span>键设 KeySkin · 使用文档</span><a href="../#demos">观看功能演示 <span aria-hidden="true">↗</span></a></footer>
    </main>
    <nav class="docs-toc" aria-label="页面目录">
      <p>在此页面</p>
      <ul>${toc}</ul>
    </nav>
  </div>
</body>
</html>
`;
}

mkdirSync(output, { recursive: true });
for (const [index, page] of pages.entries()) {
  writeFileSync(new URL(`${page[0]}.html`, output), layout(page, index));
}
