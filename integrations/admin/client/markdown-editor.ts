/**
 * The body editor: CodeMirror 6 set up to feel like writing on the page.
 * Serif, soft-wrapped, no gutters, no line numbers, and only enough colour
 * to see the Markdown marks recede.
 */
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import {
  EditorSelection,
  EditorState,
  RangeSetBuilder,
  Transaction,
  type StateCommand,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  keymap,
  placeholder,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

export interface MarkdownEditorOptions {
  parent: HTMLElement;
  doc: string;
  onChange: () => void;
  onBlur: () => void;
  /** Photos dropped or pasted, with the document position to put them at. */
  onFiles: (files: File[], pos?: number) => void;
}

export type MarkdownEditor = ReturnType<typeof createMarkdownEditor>;

const PHOTO_FILE = /\.(jpe?g|png|webp|tiff?|heic|heif|avif|gif)$/i;

export function photoFiles(data: DataTransfer | null): File[] {
  return [...(data?.files ?? [])].filter(
    (file) => file.type.startsWith('image/') || PHOTO_FILE.test(file.name),
  );
}

/* Formatting commands -------------------------------------------------- */

/** Wrap each selection in `mark`, or unwrap it if it already is. */
function toggleWrap(mark: string): StateCommand {
  return ({ state, dispatch }) => {
    const n = mark.length;
    const change = state.changeByRange((range) => {
      const before = state.sliceDoc(range.from - n, range.from);
      const after = state.sliceDoc(range.to, range.to + n);
      if (before === mark && after === mark) {
        return {
          changes: [
            { from: range.from - n, to: range.from },
            { from: range.to, to: range.to + n },
          ],
          range: EditorSelection.range(range.from - n, range.to - n),
        };
      }
      return {
        changes: [
          { from: range.from, insert: mark },
          { from: range.to, insert: mark },
        ],
        range: EditorSelection.range(range.from + n, range.to + n),
      };
    });
    dispatch(state.update(change, { scrollIntoView: true, userEvent: 'input.format' }));
    return true;
  };
}

/** ⌘K: `[text](|)`, or `[|](url)` when the selection is a URL. */
const insertLink: StateCommand = ({ state, dispatch }) => {
  const change = state.changeByRange((range) => {
    const text = state.sliceDoc(range.from, range.to);
    if (/^https?:\/\/\S+$/.test(text)) {
      return {
        changes: { from: range.from, to: range.to, insert: `[](${text})` },
        range: EditorSelection.cursor(range.from + 1),
      };
    }
    const insert = `[${text}]()`;
    const cursor = text ? range.from + insert.length - 1 : range.from + 1;
    return {
      changes: { from: range.from, to: range.to, insert },
      range: EditorSelection.cursor(cursor),
    };
  });
  dispatch(state.update(change, { scrollIntoView: true, userEvent: 'input.format' }));
  return true;
};

/* Decorations: gentle flags inside the text ---------------------------- */

const EMPTY_ALT = /!\[\]\(/g;
const UPLOADING = /!\[Uploading [^\]\n]*\]\(#upload-\d+\)/g;

class AltHint extends WidgetType {
  override eq(): boolean {
    return true;
  }
  toDOM(): HTMLElement {
    const hint = document.createElement('span');
    hint.className = 'cm-alt-hint';
    hint.textContent = 'describe this photo';
    hint.setAttribute('aria-hidden', 'true');
    return hint;
  }
  override ignoreEvent(): boolean {
    return false;
  }
}

const altHint = Decoration.widget({ widget: new AltHint(), side: 1 });
const uploading = Decoration.mark({ class: 'cm-uploading' });

function decorate(view: EditorView): DecorationSet {
  const found: Array<{ from: number; to: number; deco: Decoration }> = [];
  for (const { from, to } of view.visibleRanges) {
    const text = view.state.sliceDoc(from, to);
    for (const m of text.matchAll(UPLOADING)) {
      found.push({ from: from + m.index, to: from + m.index + m[0].length, deco: uploading });
    }
    for (const m of text.matchAll(EMPTY_ALT)) {
      const at = from + m.index + 2;
      found.push({ from: at, to: at, deco: altHint });
    }
  }
  found.sort((a, b) => a.from - b.from);
  const builder = new RangeSetBuilder<Decoration>();
  for (const { from, to, deco } of found) builder.add(from, to, deco);
  return builder.finish();
}

const flags = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = decorate(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) this.decorations = decorate(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

/* Look ----------------------------------------------------------------- */

const quiet = HighlightStyle.define([
  { tag: [t.heading1, t.heading2], fontWeight: '560', fontSize: '1.08em' },
  { tag: [t.heading3, t.heading4, t.heading5, t.heading6], fontWeight: '560' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strong, fontWeight: '640' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: [t.processingInstruction, t.contentSeparator, t.url], color: 'var(--color-muted)' },
  { tag: t.quote, fontStyle: 'italic' },
  { tag: t.monospace, backgroundColor: 'var(--color-mark)', borderRadius: '2px' },
]);

const look = EditorView.theme({
  '&': {
    color: 'var(--color-text)',
    backgroundColor: 'transparent',
    fontSize: 'var(--step-0)',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: 'var(--font-body)',
    lineHeight: 'var(--leading)',
    overflow: 'visible',
  },
  '.cm-content': {
    padding: '0 0 var(--space-3xl)',
    caretColor: 'var(--color-text)',
    fontWeight: 'var(--weight-body)',
  },
  '.cm-line': { padding: '0' },
  '.cm-placeholder': { color: 'var(--color-muted)', fontStyle: 'italic' },
  '.cm-alt-hint': {
    color: 'var(--color-muted)',
    fontStyle: 'italic',
    opacity: '0.75',
    paddingInline: '0.1em',
    cursor: 'text',
  },
  '.cm-uploading': {
    color: 'var(--color-muted)',
    fontStyle: 'italic',
  },
});

/* The editor ----------------------------------------------------------- */

export function createMarkdownEditor(options: MarkdownEditorOptions) {
  const view = new EditorView({
    parent: options.parent,
    state: EditorState.create({
      doc: options.doc,
      extensions: [
        history(),
        EditorView.lineWrapping,
        markdown({ base: markdownLanguage }),
        syntaxHighlighting(quiet),
        look,
        flags,
        placeholder('Write…'),
        EditorView.contentAttributes.of({
          'aria-label': 'Post body',
          spellcheck: 'true',
          autocorrect: 'on',
          autocapitalize: 'sentences',
        }),
        keymap.of([
          { key: 'Mod-b', run: toggleWrap('**') },
          { key: 'Mod-i', run: toggleWrap('_') },
          { key: 'Mod-k', run: insertLink },
          ...historyKeymap,
          ...defaultKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) options.onChange();
          if (update.focusChanged && !update.view.hasFocus) options.onBlur();
        }),
        EditorView.domEventHandlers({
          drop(event, view) {
            const files = photoFiles(event.dataTransfer);
            if (files.length === 0) return false;
            event.preventDefault();
            const pos = view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? undefined;
            options.onFiles(files, pos);
            return true;
          },
          paste(event) {
            const files = photoFiles(event.clipboardData);
            if (files.length === 0) return false;
            event.preventDefault();
            options.onFiles(files);
            return true;
          },
        }),
      ],
    }),
  });

  return {
    view,

    get value(): string {
      return view.state.doc.toString();
    },

    /** Replace everything (a reload from disk), keeping the cursor roughly where it was. */
    setValue(text: string) {
      const head = Math.min(view.state.selection.main.head, text.length);
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        selection: EditorSelection.cursor(head),
        annotations: Transaction.addToHistory.of(false),
      });
    },

    focus(where: 'start' | 'end' = 'end') {
      const pos = where === 'start' ? 0 : view.state.doc.length;
      view.dispatch({ selection: EditorSelection.cursor(pos), scrollIntoView: true });
      view.focus();
    },

    /**
     * Insert text as its own paragraph: after the current line if the cursor
     * is in the middle of one, with blank lines around it.
     */
    insertBlock(text: string, at = view.state.selection.main.head) {
      const doc = view.state.doc;
      const line = doc.lineAt(at);
      const pos = line.text.trim() === '' ? at : line.to;
      const before = doc.sliceString(0, pos);
      const after = doc.sliceString(pos);
      const lead =
        before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
      const tail = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
      const insert = `${lead}${text}${tail}`;
      view.dispatch({
        changes: { from: pos, insert },
        selection: EditorSelection.cursor(pos + insert.length),
        scrollIntoView: true,
        userEvent: 'input.photo',
      });
    },

    /** Swap a placeholder for its final text (or remove it, with its blank line). */
    replaceText(find: string, replacement: string): boolean {
      const doc = view.state.doc.toString();
      const from = doc.indexOf(find);
      if (from < 0) return false;
      let to = from + find.length;
      if (!replacement) {
        if (doc.startsWith('\n\n', to)) to += 2;
        else if (doc.startsWith('\n', to)) to += 1;
      }
      view.dispatch({ changes: { from, to, insert: replacement }, userEvent: 'input.photo' });
      return true;
    },
  };
}
