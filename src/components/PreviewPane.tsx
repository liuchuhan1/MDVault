import { useEffect, useMemo, useRef } from 'react';
import { renderMarkdown, renderMermaid } from '../utils/markdown';

interface PreviewPaneProps {
  source: string;
  theme: 'light' | 'dark';
}

export default function PreviewPane({ source, theme }: PreviewPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const html = useMemo(() => renderMarkdown(source), [source]);

  useEffect(() => {
    if (containerRef.current) void renderMermaid(containerRef.current, theme);
  }, [html, theme]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;

      const link = target.closest<HTMLAnchorElement>('a[href]');
      if (link) {
        const href = link.getAttribute('href') ?? '';
        if (/^https?:\/\//i.test(href)) {
          event.preventDefault();
          void window.api.openExternal(href);
        }
        return;
      }

      const button = target.closest<HTMLButtonElement>('.code-block__copy');
      if (!button) return;

      const code = button.closest('.code-block')?.querySelector('code')?.textContent ?? '';
      void navigator.clipboard.writeText(code).then(() => {
        button.textContent = '已复制';
        window.setTimeout(() => {
          button.textContent = '复制';
        }, 1500);
      });
    };

    container.addEventListener('click', handleClick);
    return () => container.removeEventListener('click', handleClick);
  }, []);

  return (
    <div className="preview-pane">
      <article
        ref={containerRef}
        className="markdown-body"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
