import { useState, type ReactNode } from 'react';
import type { EditorView } from '@codemirror/view';
import { redo, undo } from '@codemirror/commands';
import {
  Bold,
  Code,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  Quote,
  Redo2,
  Sigma,
  Smile,
  Strikethrough,
  Table,
  Undo2,
} from 'lucide-react';

interface EditorToolbarProps {
  view: EditorView | null;
}

/** 行内包裹：选中文本前后插入语法标记；无选区时插入占位文字并选中它 */
function wrap(view: EditorView, before: string, after: string, placeholder: string): void {
  const selection = view.state.selection.main;
  const selected = view.state.sliceDoc(selection.from, selection.to);
  const text = selected || placeholder;
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert: before + text + after },
    selection: {
      anchor: selection.from + before.length,
      head: selection.from + before.length + text.length,
    },
  });
  view.focus();
}

interface LineChange {
  from: number;
  to: number;
  insert: string;
}

const ANY_PREFIX = /^\s*(#{1,6}\s+|>\s+|[-*+]\s+|\d+\.\s+|- \[[ xX]\]\s+)/;

/**
 * 行级前缀切换：选中行统一加指定前缀；若全部已带该前缀则移除（再点一次取消）。
 * prefixes 参数为 [添加用前缀, 检测已存在用的正则]。
 */
function toggleLinePrefix(view: EditorView, prefix: string, hasPattern: RegExp): void {
  const selection = view.state.selection.main;
  const first = view.state.doc.lineAt(selection.from);
  const last = view.state.doc.lineAt(selection.to);
  const lines: string[] = [];
  for (let number = first.number; number <= last.number; number += 1) {
    lines.push(view.state.doc.line(number).text);
  }
  const allHave = lines.every((text) => hasPattern.test(text));
  const changes: LineChange[] = [];
  lines.forEach((text, index) => {
    const line = view.state.doc.line(first.number + index);
    if (allHave) {
      changes.push({ from: line.from, to: line.to, insert: text.replace(hasPattern, '') });
    } else {
      changes.push({ from: line.from, to: line.to, insert: prefix + text.replace(ANY_PREFIX, '') });
    }
  });
  const lastLine = view.state.doc.line(last.number);
  const lastText = changes[changes.length - 1].insert;
  view.dispatch({
    changes,
    selection: { anchor: lastLine.from + lastText.length },
  });
  view.focus();
}

/** 块级片段插入（代码块/公式块/表格/分割线），自动补齐前后换行 */
function insertBlock(view: EditorView, snippet: string, innerSelect = true): void {
  const selection = view.state.selection.main;
  const line = view.state.doc.lineAt(selection.from);
  const atLineStart = selection.from === line.from;
  const lead = atLineStart ? '' : '\n';
  const text = lead + snippet;
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert: text },
    selection: innerSelect
      ? { anchor: selection.from + lead.length, head: selection.from + text.length }
      : { anchor: selection.from + text.length },
  });
  view.focus();
}

function insertCodeBlock(view: EditorView): void {
  const selection = view.state.selection.main;
  const selected = view.state.sliceDoc(selection.from, selection.to);
  const inner = selected || '在这里输入代码';
  insertBlock(view, `\`\`\`\n${inner}\n\`\`\`\n`);
}

function insertFormulaBlock(view: EditorView): void {
  const selection = view.state.selection.main;
  const selected = view.state.sliceDoc(selection.from, selection.to);
  const inner = selected || '\\frac{a}{b}';
  insertBlock(view, `$$\n${inner}\n$$\n`);
}

function insertTable(view: EditorView): void {
  insertBlock(view, '| 列一 | 列二 | 列三 |\n| --- | --- | --- |\n| 内容 | 内容 | 内容 |\n');
}

function insertLink(view: EditorView, image: boolean): void {
  const selection = view.state.selection.main;
  const selected = view.state.sliceDoc(selection.from, selection.to);
  const alt = selected || (image ? '图片描述' : '链接文字');
  const bang = image ? '!' : '';
  const insert = `${bang}[${alt}](url)`;
  const urlStart = selection.from + bang.length + 1 + alt.length + 2;
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert },
    selection: { anchor: urlStart, head: urlStart + 3 },
  });
  view.focus();
}

function insertRule(view: EditorView): void {
  insertBlock(view, '---\n', false);
}

function insertAtCursor(view: EditorView, text: string): void {
  const selection = view.state.selection.main;
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert: text },
    selection: { anchor: selection.from + text.length },
  });
  view.focus();
}

const EMOJIS: Array<[string, string]> = [
  ['😄', ':smile:'],
  ['😂', ':joy:'],
  ['👍', ':thumbsup:'],
  ['❤️', ':heart:'],
  ['🔥', ':fire:'],
  ['🎉', ':tada:'],
  ['💡', ':bulb:'],
  ['✅', ':white_check_mark:'],
  ['⭐', ':star:'],
  ['🤔', ':thinking:'],
];

function ToolbarButton({
  title,
  onClick,
  children,
}: {
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className="editor-toolbar__btn" title={title} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      {children}
    </button>
  );
}

function Separator() {
  return <span className="editor-toolbar__sep" />;
}

/** Markdown 编辑工具栏（参考 Obsidian 源码模式与 GitHub 编辑器 toolbar 的插入逻辑） */
export default function EditorToolbar({ view }: EditorToolbarProps) {
  const [emojiOpen, setEmojiOpen] = useState(false);
  const disabled = !view;

  return (
    <div className="editor-toolbar">
      <ToolbarButton title="一级标题" onClick={() => !disabled && toggleLinePrefix(view, '# ', /^#\s+/)}>
        <Heading1 size={15} />
      </ToolbarButton>
      <ToolbarButton title="二级标题" onClick={() => !disabled && toggleLinePrefix(view, '## ', /^##\s+/)}>
        <Heading2 size={15} />
      </ToolbarButton>
      <ToolbarButton title="三级标题" onClick={() => !disabled && toggleLinePrefix(view, '### ', /^###\s+/)}>
        <Heading3 size={15} />
      </ToolbarButton>
      <Separator />
      <ToolbarButton title="粗体（Ctrl+B）" onClick={() => !disabled && wrap(view, '**', '**', '粗体文字')}>
        <Bold size={15} />
      </ToolbarButton>
      <ToolbarButton title="斜体" onClick={() => !disabled && wrap(view, '*', '*', '斜体文字')}>
        <Italic size={15} />
      </ToolbarButton>
      <ToolbarButton title="删除线" onClick={() => !disabled && wrap(view, '~~', '~~', '删除文字')}>
        <Strikethrough size={15} />
      </ToolbarButton>
      <ToolbarButton title="行内代码" onClick={() => !disabled && wrap(view, '`', '`', 'code')}>
        <Code size={15} />
      </ToolbarButton>
      <ToolbarButton title="代码块" onClick={() => !disabled && insertCodeBlock(view)}>
        <FileCode2 size={15} />
      </ToolbarButton>
      <Separator />
      <ToolbarButton title="引用" onClick={() => !disabled && toggleLinePrefix(view, '> ', /^>\s+/)}>
        <Quote size={15} />
      </ToolbarButton>
      <ToolbarButton title="无序列表" onClick={() => !disabled && toggleLinePrefix(view, '- ', /^[-*+]\s+/)}>
        <List size={15} />
      </ToolbarButton>
      <ToolbarButton title="有序列表" onClick={() => !disabled && toggleLinePrefix(view, '1. ', /^\d+\.\s+/)}>
        <ListOrdered size={15} />
      </ToolbarButton>
      <ToolbarButton title="任务列表" onClick={() => !disabled && toggleLinePrefix(view, '- [ ] ', /^- \[[ xX]\]\s+/)}>
        <ListTodo size={15} />
      </ToolbarButton>
      <Separator />
      <ToolbarButton title="表格" onClick={() => !disabled && insertTable(view)}>
        <Table size={15} />
      </ToolbarButton>
      <ToolbarButton title="插入链接" onClick={() => !disabled && insertLink(view, false)}>
        <Link2 size={15} />
      </ToolbarButton>
      <ToolbarButton title="插入图片" onClick={() => !disabled && insertLink(view, true)}>
        <ImageIcon size={15} />
      </ToolbarButton>
      <ToolbarButton title="分割线" onClick={() => !disabled && insertRule(view)}>
        <Minus size={15} />
      </ToolbarButton>
      <Separator />
      <ToolbarButton title="行内公式" onClick={() => !disabled && wrap(view, '$', '$', '公式')}>
        <Sigma size={15} />
      </ToolbarButton>
      <ToolbarButton title="公式块" onClick={() => !disabled && insertFormulaBlock(view)}>
        <span className="editor-toolbar__formula">∑</span>
      </ToolbarButton>
      <div className="editor-toolbar__emoji">
        <ToolbarButton title="表情" onClick={() => setEmojiOpen((open) => !open)}>
          <Smile size={15} />
        </ToolbarButton>
        {emojiOpen && (
          <div className="editor-toolbar__emoji-panel">
            {EMOJIS.map(([native, shortcode]) => (
              <button
                key={shortcode}
                type="button"
                title={shortcode}
                onClick={() => {
                  if (view) insertAtCursor(view, shortcode);
                  setEmojiOpen(false);
                }}
              >
                {native}
              </button>
            ))}
          </div>
        )}
      </div>
      <Separator />
      <ToolbarButton title="撤销" onClick={() => !disabled && undo(view)}>
        <Undo2 size={15} />
      </ToolbarButton>
      <ToolbarButton title="重做" onClick={() => !disabled && redo(view)}>
        <Redo2 size={15} />
      </ToolbarButton>
    </div>
  );
}
