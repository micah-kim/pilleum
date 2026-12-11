/** The posts list: filter as you type, start a new post, stay current. */
import { api, ApiError } from './api.ts';

const filter = document.querySelector<HTMLInputElement>('[data-filter]');
const count = document.querySelector<HTMLElement>('[data-count]');
const items = [...document.querySelectorAll<HTMLLIElement>('[data-post]')];
const newPost = document.querySelector<HTMLButtonElement>('[data-new-post]');
const notice = document.querySelector<HTMLElement>('[data-notice]');

const plural = (n: number) => (n === 1 ? '1 post' : `${n} posts`);

function applyFilter() {
  const words = (filter?.value ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0;
  for (const item of items) {
    const text = item.dataset.post ?? '';
    const match = words.every((word) => text.includes(word));
    item.hidden = !match;
    if (match) shown++;
  }
  if (count) {
    count.textContent =
      words.length === 0 ? plural(items.length) : shown === 0 ? 'No posts match' : plural(shown);
  }
}

filter?.addEventListener('input', applyFilter);
filter?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    const first = items.find((item) => !item.hidden)?.querySelector('a');
    if (first) first.click();
  } else if (event.key === 'Escape') {
    filter.value = '';
    applyFilter();
  }
});

let creating = false;
newPost?.addEventListener('click', async () => {
  if (creating) return;
  creating = true;
  newPost.disabled = true;
  try {
    const post = await api.post<{ slug: string }>('/posts');
    location.assign(`/admin/edit/${post.slug}/`);
  } catch (error) {
    creating = false;
    newPost.disabled = false;
    if (notice) {
      notice.hidden = false;
      notice.textContent = `Couldn’t start a post: ${error instanceof ApiError ? error.message : String(error)}`;
    }
  }
});

// Posts changed on disk: refresh, unless you are in the middle of filtering.
window.addEventListener('pilleum:content-changed', () => {
  if (!creating && document.activeElement !== filter) location.reload();
});

// Arriving from "Move to trash": say so once, then tidy the address.
const trashed = new URL(location.href).searchParams.get('trashed');
if (trashed && notice) {
  notice.hidden = false;
  notice.textContent = `Moved “${trashed}” to the trash.`;
  history.replaceState(null, '', '/admin/');
}
applyFilter();
