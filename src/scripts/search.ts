import type MiniSearch from 'minisearch';
import type { SearchResult } from 'minisearch';
import { formatDate } from '../lib/dates.ts';
import { indexOptions, queryOptions, snippet, type SearchDocument } from '../lib/search.ts';

/**
 * The search page. MiniSearch and the index load on demand (first focus,
 * first keystroke, or once the page is idle), then results update as you
 * type. ↓/↑ move through results, Enter opens one, Esc clears.
 */

const form = document.querySelector<HTMLFormElement>('[data-search]');
const input = document.querySelector<HTMLInputElement>('[data-search-input]');
const list = document.querySelector<HTMLOListElement>('[data-results]');
const status = document.querySelector<HTMLElement>('[data-status]');
const locale = form?.dataset.locale || 'en-GB';

let engine: Promise<MiniSearch<SearchDocument>> | undefined;
let total = 0;

function load(): Promise<MiniSearch<SearchDocument>> {
  engine ??= (async () => {
    const [{ default: MiniSearchClass }, response] = await Promise.all([
      import('minisearch'),
      fetch('/search-index.json'),
    ]);
    if (!response.ok) throw new Error(`The search index didn’t load (${response.status})`);
    const documents = (await response.json()) as SearchDocument[];
    const index = new MiniSearchClass<SearchDocument>(indexOptions);
    index.addAll(documents);
    total = documents.length;
    return index;
  })();
  return engine;
}

function say(text: string) {
  if (status) status.textContent = text;
}

function resultItem(result: SearchResult): HTMLLIElement {
  const li = document.createElement('li');
  const a = document.createElement('a');
  a.href = String(result.url);
  a.className = 'result';
  const title = document.createElement('span');
  title.className = 'result__title';
  title.textContent = String(result.title);
  const meta = document.createElement('span');
  meta.className = 'result__date';
  if (result.date) meta.textContent = formatDate(String(result.date), locale);
  const text = document.createElement('span');
  text.className = 'result__snippet';
  const parts = snippet(String(result.text || result.description || ''), result.terms);
  for (const part of parts) {
    if (part.match) {
      const mark = document.createElement('mark');
      mark.textContent = part.text;
      text.append(mark);
    } else {
      text.append(part.text);
    }
  }
  a.append(title, meta, text);
  li.append(a);
  return li;
}

// The query whose results are on screen. Rendering the same query again
// would replace the list and drop keyboard focus from a result.
let shown: string | null = null;

async function run(query: string) {
  const url = new URL(location.href);
  if (query) url.searchParams.set('q', query);
  else url.searchParams.delete('q');
  history.replaceState(history.state, '', url);

  if (!list) return;
  if (!query.trim()) {
    shown = '';
    list.replaceChildren();
    say(total ? `Search ${total} posts.` : '');
    return;
  }
  let index: MiniSearch<SearchDocument>;
  try {
    index = await load();
  } catch (error) {
    say(error instanceof Error ? error.message : 'Search isn’t available right now.');
    return;
  }
  if (input && input.value !== query) return; // a newer query is on its way
  if (query === shown) return;
  shown = query;
  const results = index.search(query, queryOptions).slice(0, 30);
  list.replaceChildren(...results.map(resultItem));
  say(
    results.length === 0
      ? `No posts match “${query}”.`
      : `${results.length} ${results.length === 1 ? 'post' : 'posts'}`,
  );
}

function links(): HTMLAnchorElement[] {
  return [...(list?.querySelectorAll<HTMLAnchorElement>('a.result') ?? [])];
}

if (form && input && list) {
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    links()[0]?.click();
  });
  input.addEventListener('input', () => void run(input.value));
  input.addEventListener(
    'focus',
    () =>
      void load()
        .then(() => run(input.value))
        .catch(() => {}),
    { once: true },
  );
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      links()[0]?.focus();
    } else if (event.key === 'Escape' && input.value) {
      event.preventDefault();
      input.value = '';
      void run('');
    }
  });
  list.addEventListener('keydown', (event) => {
    const all = links();
    const i = all.indexOf(document.activeElement as HTMLAnchorElement);
    if (i === -1) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      all[Math.min(i + 1, all.length - 1)]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      (i === 0 ? input : all[i - 1])?.focus();
    } else if (event.key === 'Escape') {
      input.focus();
    }
  });

  const initial = new URLSearchParams(location.search).get('q') ?? '';
  if (initial) input.value = initial;
  if (initial) void run(initial);
  else {
    const idle = window.requestIdleCallback ?? ((fn: () => void) => setTimeout(fn, 200));
    idle(
      () =>
        void load()
          .then(() => run(input.value))
          .catch(() => {}),
    );
  }
  form.classList.add('is-ready');
}
