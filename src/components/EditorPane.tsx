import { useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { markdown as markdownLanguage } from '@codemirror/lang-markdown';
import { LanguageDescription, LanguageSupport, StreamLanguage } from '@codemirror/language';
import {
  javascript as jsMode,
  json as jsonMode,
  typescript as tsMode,
} from '@codemirror/legacy-modes/mode/javascript';
import {
  c as cMode,
  cpp as cppMode,
  csharp as csharpMode,
  dart as dartMode,
  java as javaMode,
  kotlin as kotlinMode,
  scala as scalaMode,
} from '@codemirror/legacy-modes/mode/clike';
import { python as pythonMode } from '@codemirror/legacy-modes/mode/python';
import { go as goMode } from '@codemirror/legacy-modes/mode/go';
import { rust as rustMode } from '@codemirror/legacy-modes/mode/rust';
import { sql as sqlMode } from '@codemirror/legacy-modes/mode/sql';
import { shell as shellMode } from '@codemirror/legacy-modes/mode/shell';
import { yaml as yamlMode } from '@codemirror/legacy-modes/mode/yaml';
import { toml as tomlMode } from '@codemirror/legacy-modes/mode/toml';
import { xml as xmlMode } from '@codemirror/legacy-modes/mode/xml';
import { css as cssMode } from '@codemirror/legacy-modes/mode/css';
import { ruby as rubyMode } from '@codemirror/legacy-modes/mode/ruby';
import { swift as swiftMode } from '@codemirror/legacy-modes/mode/swift';
import { lua as luaMode } from '@codemirror/legacy-modes/mode/lua';
import { perl as perlMode } from '@codemirror/legacy-modes/mode/perl';
import { diff as diffMode } from '@codemirror/legacy-modes/mode/diff';
import { oneDark } from '@codemirror/theme-one-dark';
import { githubLight } from '@uiw/codemirror-theme-github';
import { EditorView } from '@codemirror/view';
import EditorToolbar from './EditorToolbar';

/** 把 legacy 语法模式包成 LanguageSupport */
const stream = (mode: unknown) => new LanguageSupport(StreamLanguage.define(mode as never));

/** Markdown 围栏代码块的常见语言 → 高亮模式（编辑器内嵌高亮） */
const codeLanguages = [
  LanguageDescription.of({ name: 'javascript', alias: ['js', 'jsx', 'mjs', 'cjs', 'node'], load: async () => stream(jsMode) }),
  LanguageDescription.of({ name: 'json', alias: ['json5', 'jsonc', 'map'], load: async () => stream(jsonMode) }),
  LanguageDescription.of({ name: 'typescript', alias: ['ts', 'tsx'], load: async () => stream(tsMode) }),
  LanguageDescription.of({ name: 'python', alias: ['py', 'python3', 'py3'], load: async () => stream(pythonMode) }),
  LanguageDescription.of({ name: 'java', load: async () => stream(javaMode) }),
  LanguageDescription.of({ name: 'c', alias: ['h'], load: async () => stream(cMode) }),
  LanguageDescription.of({ name: 'cpp', alias: ['c++', 'cc', 'cxx', 'hpp', 'hh'], load: async () => stream(cppMode) }),
  LanguageDescription.of({ name: 'csharp', alias: ['cs', 'c#'], load: async () => stream(csharpMode) }),
  LanguageDescription.of({ name: 'kotlin', alias: ['kt', 'kts'], load: async () => stream(kotlinMode) }),
  LanguageDescription.of({ name: 'scala', load: async () => stream(scalaMode) }),
  LanguageDescription.of({ name: 'dart', load: async () => stream(dartMode) }),
  LanguageDescription.of({ name: 'go', alias: ['golang'], load: async () => stream(goMode) }),
  LanguageDescription.of({ name: 'rust', alias: ['rs'], load: async () => stream(rustMode) }),
  LanguageDescription.of({ name: 'sql', alias: ['mysql', 'postgresql', 'postgres', 'sqlite'], load: async () => stream(sqlMode) }),
  LanguageDescription.of({ name: 'shell', alias: ['sh', 'bash', 'zsh', 'console', 'shell-session'], load: async () => stream(shellMode) }),
  LanguageDescription.of({ name: 'yaml', alias: ['yml'], load: async () => stream(yamlMode) }),
  LanguageDescription.of({ name: 'toml', alias: ['ini'], load: async () => stream(tomlMode) }),
  LanguageDescription.of({ name: 'xml', alias: ['html', 'svg', 'xsl'], load: async () => stream(xmlMode) }),
  LanguageDescription.of({ name: 'css', alias: ['scss', 'less'], load: async () => stream(cssMode) }),
  LanguageDescription.of({ name: 'ruby', alias: ['rb', 'gemfile'], load: async () => stream(rubyMode) }),
  LanguageDescription.of({ name: 'swift', load: async () => stream(swiftMode) }),
  LanguageDescription.of({ name: 'lua', load: async () => stream(luaMode) }),
  LanguageDescription.of({ name: 'perl', alias: ['pl', 'pm'], load: async () => stream(perlMode) }),
  LanguageDescription.of({ name: 'diff', alias: ['patch'], load: async () => stream(diffMode) }),
];

interface EditorPaneProps {
  value: string;
  onChange: (value: string) => void;
  theme: 'light' | 'dark';
}

export default function EditorPane({ value, onChange, theme }: EditorPaneProps) {
  const [view, setView] = useState<EditorView | null>(null);

  return (
    <div className="editor-pane">
      <EditorToolbar view={view} />
      <CodeMirror
        value={value}
        height="100%"
        theme={theme === 'dark' ? oneDark : githubLight}
        extensions={[markdownLanguage({ codeLanguages }), EditorView.lineWrapping]}
        onChange={onChange}
        onCreateEditor={(editorView) => setView(editorView)}
        basicSetup={{
          foldGutter: false,
          highlightActiveLine: true,
          highlightActiveLineGutter: true,
          bracketMatching: true,
          closeBrackets: true,
          autocompletion: false,
        }}
        className="editor-pane__code"
      />
    </div>
  );
}
