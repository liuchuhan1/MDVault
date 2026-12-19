import CodeMirror from '@uiw/react-codemirror';
import { markdown as markdownLanguage } from '@codemirror/lang-markdown';
import { oneDark } from '@codemirror/theme-one-dark';
import { githubLight } from '@uiw/codemirror-theme-github';
import { EditorView } from '@codemirror/view';

interface EditorPaneProps {
  value: string;
  onChange: (value: string) => void;
  theme: 'light' | 'dark';
}

export default function EditorPane({ value, onChange, theme }: EditorPaneProps) {
  return (
    <div className="editor-pane">
      <CodeMirror
        value={value}
        height="100%"
        theme={theme === 'dark' ? oneDark : githubLight}
        extensions={[markdownLanguage(), EditorView.lineWrapping]}
        onChange={onChange}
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
