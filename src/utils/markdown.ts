import MarkdownIt from 'markdown-it';
import { full as emoji } from 'markdown-it-emoji';
import { katex } from '@mdit/plugin-katex';
import hljs from 'highlight.js/lib/common';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import mermaid from 'mermaid';
import 'katex/dist/katex.min.css';

// common 子集不含 dockerfile，单独注册
hljs.registerLanguage('dockerfile', dockerfile);

const escapeHtml = MarkdownIt().utils.escapeHtml;

/** 无需高亮的语言别名 */
const PLAIN_LANGS = new Set(['', 'text', 'txt', 'plain', 'plaintext', 'mermaid', 'flowchart']);

/** 用 highlight.js 给代码块上色；未知语言或高亮失败时退回纯文本转义 */
function highlightCode(code: string, language: string): string {
  const lang = language.toLowerCase();
  try {
    if (!PLAIN_LANGS.has(lang) && hljs.getLanguage(lang)) {
      return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
    }
  } catch {
    /* 高亮失败退回纯文本 */
  }
  return escapeHtml(code);
}

export const markdown = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: true,
  breaks: false,
})
  .use(emoji)
  .use(katex);

/** 代码块复制按钮 + Mermaid 流程图容器 */
markdown.renderer.rules.fence = (tokens, idx) => {
  const token = tokens[idx];
  const language = token.info.trim().split(/\s+/)[0] || 'text';
  const code = token.content.replace(/\n$/, '');

  if (language === 'mermaid' || language === 'flowchart') {
    return `<div class="mermaid-block" data-source="${escapeHtml(code)}">${escapeHtml(code)}</div>\n`;
  }

  return [
    '<div class="code-block">',
    '<div class="code-block__head">',
    `<span class="code-block__lang">${escapeHtml(language)}</span>`,
    '<button class="code-block__copy" type="button" title="复制代码">复制</button>',
    '</div>',
    `<pre><code class="hljs language-${escapeHtml(language)}">${highlightCode(code, language)}</code></pre>`,
    '</div>\n',
  ].join('');
};

export function renderMarkdown(source: string): string {
  return markdown.render(source);
}

let mermaidTheme: 'light' | 'dark' | '' = '';

/** 渲染容器内尚未处理的 Mermaid 图表 */
export async function renderMermaid(container: HTMLElement, theme: 'light' | 'dark'): Promise<void> {
  const nodes = Array.from(container.querySelectorAll<HTMLElement>('.mermaid-block'));
  if (nodes.length === 0) return;

  if (mermaidTheme !== theme) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: theme === 'dark' ? 'dark' : 'default',
      fontFamily: 'inherit',
    });
    mermaidTheme = theme;
    nodes.forEach((node) => {
      node.dataset.rendered = '';
    });
  }

  for (const node of nodes) {
    if (node.dataset.rendered === 'true') continue;

    const source = node.dataset.source ?? node.textContent ?? '';
    const id = `mmd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const holder = document.createElement('div');
    holder.id = id;
    holder.style.cssText = 'position:absolute;left:-9999px;top:0;';
    document.body.appendChild(holder);

    try {
      const { svg } = await mermaid.render(id, source, holder);
      node.innerHTML = svg;
      node.dataset.rendered = 'true';
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      node.innerHTML = `<pre class="mermaid-error">流程图渲染失败：${escapeHtml(detail)}</pre>`;
      node.dataset.rendered = 'true';
    } finally {
      holder.remove();
    }
  }
}

export function countWords(source: string): { chars: number; lines: number } {
  return {
    chars: source.length,
    lines: source.split('\n').length,
  };
}
