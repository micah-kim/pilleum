/**
 * The post editor. Every write to disk goes through one queue, so saves,
 * renames, publishing and the trash never overlap or arrive out of order.
 *
 * Saving: one second after you stop typing, when you leave a field, and on
 * ⌘S. Each save sends the version it started from; if the file changed on
 * disk in the meantime the server says so and nothing is overwritten until
 * you choose (Reload, or Keep mine).
 */
import { findImages, localFile } from '../../../src/lib/markdown-images.ts';
import { isSlug, slugify } from '../../../src/lib/slug.ts';
import type {
  EditableFrontmatter,
  IngestedImage,
  PostDocument,
  SaveResult,
} from '../../../src/lib/store/index.ts';
import { api, ApiError, postPath } from './api.ts';
import { createMarkdownEditor, photoFiles } from './markdown-editor.ts';
import { createTopics } from './topics.ts';

interface EditorData {
  post: PostDocument;
  errors: string[];
  warnings: string[];
}

interface SaveOptions {
  /** Publish (false) or unpublish (true) as part of this save. */
  draft?: boolean;
  /** The page is going away: let the request outlive it. */
  keepalive?: boolean;
  /** ⌘S: say "Saved" even when there was nothing to save. */
  explicit?: boolean;
}

type Snapshot = { frontmatter: EditableFrontmatter; body: string };
type Tone = 'ok' | 'warning' | 'error';

const $ = <T extends Element = HTMLElement>(selector: string): T => {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing ${selector}`);
  return found;
};

const data = JSON.parse($('#editor-data').textContent ?? '{}') as EditorData;

const el = {
  back: $<HTMLAnchorElement>('[data-back]'),
  title: $<HTMLTextAreaElement>('#title'),
  date: $<HTMLInputElement>('#date'),
  dateHint: $('#date-hint'),
  description: $<HTMLTextAreaElement>('#description'),
  slug: $<HTMLInputElement>('#slug'),
  status: $('[data-status]'),
  announce: $('[data-announce]'),
  state: $('[data-state]'),
  publish: $<HTMLButtonElement>('[data-publish]'),
  conflict: $('[data-conflict]'),
  reload: $<HTMLButtonElement>('[data-reload]'),
  keep: $<HTMLButtonElement>('[data-keep]'),
  workspace: $('[data-workspace]'),
  write: $('#panel-write'),
  body: $('[data-body]'),
  addPhotos: $<HTMLButtonElement>('[data-add-photos]'),
  fileInput: $<HTMLInputElement>('[data-file-input]'),
  trash: $<HTMLButtonElement>('[data-trash]'),
  preview: $<HTMLIFrameElement>('[data-preview]'),
};

const fieldErrors: Record<string, { input: HTMLElement; slot: HTMLElement }> = {
  title: { input: el.title, slot: $('#title-error') },
  date: { input: el.date, slot: $('#date-error') },
  slug: { input: el.slug, slot: $('#slug-error') },
  description: { input: el.description, slot: $('#description-error') },
};

let slug = data.post.slug;
let version = data.post.version;
let draft = data.post.frontmatter.draft;
let conflictVersion: string | null = null;
let saveTimer: number | undefined;
let previewTimer: number | undefined;
let queue: Promise<unknown> = Promise.resolve();
let busy = 0;
let uploads = 0;
let uploadCount = 0;
let confirmingPublish = false;
let leaving = false;

const topics = createTopics($('[data-topics]'), {
  initial: data.post.frontmatter.topics,
  onChange: edited,
});

const editor = createMarkdownEditor({
  parent: el.body,
  doc: data.post.body,
  onChange: edited,
  onBlur: () => void save(),
  onFiles: (files, pos) => void addPhotos(files, pos),
});

// A new draft's address follows its title, until it is published or you
// change the address yourself.
let followTitle = draft && (slug === slugify(el.title.value) || /^untitled(?:-\d+)?$/.test(slug));
let followedBase = slugify(el.title.value);

function snapshot(): Snapshot {
  return {
    frontmatter: {
      title: el.title.value.trim(),
      date: el.date.value || null,
      topics: topics.value,
      description: el.description.value.trim(),
      draft,
    },
    body: editor.value,
  };
}

const fingerprint = (snap: Snapshot) => JSON.stringify(snap);
let saved = fingerprint(snapshot());
const isDirty = () => fingerprint(snapshot()) !== saved;

/* Status ---------------------------------------------------------------- */

function setStatus(text: string, tone: Tone = 'ok', announce = tone !== 'ok') {
  el.status.textContent = text;
  el.status.dataset.tone = tone;
  if (announce) el.announce.textContent = text;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function showFieldErrors(errors: Record<string, string> = {}) {
  clearFieldErrors();
  for (const [field, text] of Object.entries(errors)) {
    const target = fieldErrors[field];
    if (!target) continue;
    target.slot.textContent = text;
    target.slot.hidden = false;
    target.input.setAttribute('aria-invalid', 'true');
  }
}

function clearFieldErrors() {
  for (const { input, slot } of Object.values(fieldErrors)) {
    slot.hidden = true;
    slot.textContent = '';
    input.removeAttribute('aria-invalid');
  }
}

function renderState() {
  el.publish.textContent = draft ? 'Publish' : 'Unpublish';
  // Publishing is the one filled button; unpublishing is rare, so it stays quiet.
  el.publish.className = draft ? 'button button--primary' : 'quiet';
  if (draft) {
    const mark = document.createElement('span');
    mark.className = 'draft-mark';
    mark.textContent = 'Draft';
    el.state.replaceChildren(mark);
  } else {
    const link = document.createElement('a');
    link.href = `/posts/${slug}/`;
    link.textContent = 'Published';
    el.state.replaceChildren(link);
  }
  el.dateHint.textContent = draft && !el.date.value ? 'set when you publish' : '';
  document.title = `${el.title.value.trim() || 'Untitled'} · Desk`;
}

function showIssues(errors: string[], warnings: string[], prefix = '') {
  const notes = [...errors, ...warnings];
  const text = [prefix, notes[0]].filter(Boolean).join(' · ');
  setStatus(text, errors.length > 0 ? 'error' : notes.length > 0 ? 'warning' : 'ok', false);
  el.status.title = notes.join('\n');
}

/* Saving ---------------------------------------------------------------- */

function edited() {
  if (confirmingPublish) {
    confirmingPublish = false;
    renderState();
  }
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void save(), 1000);
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    busy++;
    try {
      return await task();
    } finally {
      busy--;
    }
  });
  queue = run.catch(() => undefined);
  return run;
}

function save(options: SaveOptions = {}): Promise<boolean> {
  window.clearTimeout(saveTimer);
  return enqueue(() => write(options));
}

/** Runs inside the queue. */
async function write(options: SaveOptions = {}): Promise<boolean> {
  if (conflictVersion || leaving) return false;
  if (uploads > 0 && options.draft === undefined && !options.keepalive) {
    edited(); // wait for the photos, then try again
    return false;
  }
  const snap = snapshot();
  if (options.draft !== undefined) snap.frontmatter.draft = options.draft;
  if (options.draft === undefined && fingerprint(snap) === saved) {
    if (options.explicit) setStatus('Saved');
    return true;
  }
  setStatus('Saving…');
  try {
    const result = await api.put<SaveResult>(
      postPath(slug),
      { ...snap, baseVersion: version },
      { keepalive: options.keepalive ?? false },
    );
    version = result.version;
    draft = result.frontmatter.draft;
    if (!el.date.value && result.frontmatter.date) el.date.value = result.frontmatter.date;
    if (topics.value.join() !== result.frontmatter.topics.join()) {
      topics.set(result.frontmatter.topics);
    }
    saved = fingerprint({
      frontmatter: {
        ...snap.frontmatter,
        date: el.date.value || null,
        topics: result.frontmatter.topics,
        draft,
      },
      body: snap.body,
    });
    clearFieldErrors();
    renderState();
    showIssues(result.errors, result.warnings, 'Saved');
    expectPreview();
    if (followTitle && draft) await followSlug();
    if (isDirty()) edited();
    return true;
  } catch (error) {
    return failed(error);
  }
}

function failed(error: unknown): false {
  if (error instanceof ApiError && error.code === 'conflict') {
    showConflict(String(error.data.currentVersion));
  } else if (error instanceof ApiError && error.status === 422) {
    showFieldErrors(error.data.fieldErrors as Record<string, string>);
    setStatus(error.message, 'error');
  } else {
    setStatus(`Couldn’t save: ${message(error)}`, 'error');
    // The server may be restarting: try again shortly.
    if (!(error instanceof ApiError) || error.status === 0 || error.status >= 500) {
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => void save(), 4000);
    }
  }
  return false;
}

/* Changed on disk ------------------------------------------------------- */

function showConflict(currentVersion: string) {
  conflictVersion = currentVersion;
  el.conflict.hidden = false;
  setStatus('Not saved: this post changed on disk', 'error', false);
}

function hideConflict() {
  conflictVersion = null;
  el.conflict.hidden = true;
}

function load(post: PostDocument) {
  el.title.value = post.frontmatter.title;
  el.date.value = post.frontmatter.date ?? '';
  el.description.value = post.frontmatter.description;
  topics.set(post.frontmatter.topics);
  draft = post.frontmatter.draft;
  editor.setValue(post.body);
  version = post.version;
  saved = fingerprint(snapshot());
  window.clearTimeout(saveTimer);
  grow(el.title);
  grow(el.description);
  renderState();
}

el.reload.addEventListener('click', () => {
  void enqueue(async () => {
    try {
      load(await api.get<PostDocument>(postPath(slug)));
      hideConflict();
      setStatus('Reloaded from disk');
    } catch (error) {
      setStatus(`Couldn’t reload: ${message(error)}`, 'error');
    }
  });
});

el.keep.addEventListener('click', () => {
  if (!conflictVersion) return;
  version = conflictVersion;
  hideConflict();
  void save({ explicit: true });
});

// Something changed in the content folder (perhaps this post, in another
// editor). If it is this post and you have nothing unsaved, take the new
// version quietly; otherwise ask.
window.addEventListener('pilleum:content-changed', () => {
  if (busy > 0 || uploads > 0 || conflictVersion) return;
  void enqueue(async () => {
    let post: PostDocument;
    try {
      post = await api.get<PostDocument>(postPath(slug));
    } catch {
      return;
    }
    if (post.version === version) return;
    if (isDirty()) {
      showConflict(post.version);
      return;
    }
    load(post);
    setStatus('Updated from disk');
  });
});

/* Fields ---------------------------------------------------------------- */

// The title and description are one-line values in textareas, so they wrap
// instead of scrolling sideways. CSS field-sizing grows them where it can;
// elsewhere grow() does, and again whenever their width changes.
const sizesItself = CSS.supports('field-sizing', 'content');
const widths = new WeakMap<Element, number>();

function grow(field: HTMLTextAreaElement) {
  if (sizesItself) return;
  field.style.height = 'auto';
  field.style.height = `${field.scrollHeight}px`;
}

if (!sizesItself) {
  const resized = new ResizeObserver((entries) => {
    for (const { target, contentRect } of entries) {
      if (widths.get(target) === contentRect.width) continue;
      widths.set(target, contentRect.width);
      grow(target as HTMLTextAreaElement);
    }
  });
  resized.observe(el.title);
  resized.observe(el.description);
}

for (const field of [el.title, el.description]) {
  field.addEventListener('input', () => {
    if (field.value.includes('\n')) field.value = field.value.replace(/\s*\n\s*/g, ' ');
    grow(field);
    edited();
  });
  // Enter moves on to the writing rather than breaking the line.
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      editor.focus('start');
    }
  });
}
el.date.addEventListener('input', edited);
el.date.addEventListener('change', () => {
  edited();
  renderState();
});

// Leaving any field saves.
el.write.addEventListener('focusout', (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
    void save();
  }
});

/* The address ------------------------------------------------------------ */

async function moveTo(next: string) {
  const result = await api.post<{ slug: string }>(`${postPath(slug)}/rename`, { newSlug: next });
  slug = result.slug;
  el.slug.value = slug;
  history.replaceState(null, '', `/admin/edit/${slug}/`);
  movePreview();
  renderState();
}

/** Runs inside the queue. */
async function followSlug() {
  const base = slugify(el.title.value);
  if (!base || base === followedBase) return;
  followedBase = base;
  for (let n = 1; n <= 50; n++) {
    const candidate = n === 1 ? base : `${base.slice(0, 76).replace(/-+$/, '')}-${n}`;
    if (candidate === slug) return;
    try {
      await moveTo(candidate);
      return;
    } catch (error) {
      if (error instanceof ApiError && error.code === 'slug-taken') continue;
      setStatus(`Couldn’t change the address: ${message(error)}`, 'error');
      return;
    }
  }
}

async function renameFromField() {
  const wanted = el.slug.value.trim();
  if (wanted === slug) return;
  if (!isSlug(wanted)) {
    showFieldErrors({ slug: 'Use lowercase letters, numbers and single hyphens' });
    return;
  }
  if (
    !draft &&
    !window.confirm(
      `“${slug}” is published. Changing its address breaks links to it. Change it to “${wanted}”?`,
    )
  ) {
    el.slug.value = slug;
    return;
  }
  followTitle = false;
  window.clearTimeout(saveTimer);
  await enqueue(async () => {
    await write();
    try {
      await moveTo(wanted);
      clearFieldErrors();
      setStatus('Address changed', 'ok', true);
    } catch (error) {
      if (error instanceof ApiError && (error.code === 'slug-taken' || error.status === 422)) {
        showFieldErrors({ slug: error.message });
      } else {
        setStatus(`Couldn’t change the address: ${message(error)}`, 'error');
      }
    }
  });
}

el.slug.addEventListener('input', () => {
  followTitle = false;
});
el.slug.addEventListener('change', () => void renameFromField());
el.slug.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    void renameFromField();
  }
});

/* Publishing ------------------------------------------------------------- */

async function publish() {
  clearFieldErrors();
  if (!el.title.value.trim()) {
    showFieldErrors({ title: 'A published post needs a title' });
    setStatus('Give it a title first', 'error');
    el.title.focus();
    return;
  }
  if (uploads > 0) {
    setStatus('Wait for the photos to finish', 'warning');
    return;
  }
  const undescribed = findImages(editor.value).filter(
    (image) => localFile(image.src) && !image.alt.trim(),
  ).length;
  if (undescribed > 0 && !confirmingPublish) {
    confirmingPublish = true;
    el.publish.textContent = 'Publish anyway';
    const what = undescribed === 1 ? 'One photo has' : `${undescribed} photos have`;
    setStatus(`${what} no description (alt text). Add one, or publish anyway.`, 'warning');
    return;
  }
  confirmingPublish = false;
  window.clearTimeout(saveTimer);
  const ok = await enqueue(async () => {
    if (followTitle) await followSlug();
    return write({ draft: false });
  });
  if (ok) {
    followTitle = false;
    setStatus('Published', 'ok', true);
  }
}

async function unpublish() {
  const ok = await save({ draft: true });
  if (ok) setStatus('Unpublished: it’s a draft again', 'ok', true);
}

el.publish.addEventListener('click', () => void (draft ? publish() : unpublish()));

/* Trash ------------------------------------------------------------------ */

el.trash.addEventListener('click', () => {
  if (
    !window.confirm('Move this post to the trash? It goes to content/.trash/, not away for good.')
  ) {
    return;
  }
  window.clearTimeout(saveTimer);
  void enqueue(async () => {
    await write();
    try {
      await api.delete(postPath(slug));
      leaving = true;
      location.assign(`/admin/?trashed=${encodeURIComponent(el.title.value.trim() || slug)}`);
    } catch (error) {
      setStatus(`Couldn’t move it to the trash: ${message(error)}`, 'error');
    }
  });
});

/* Photos ----------------------------------------------------------------- */

async function addPhotos(files: File[], pos?: number) {
  if (files.length === 0) return;
  const tokens = files.map(
    (file) => `![Uploading ${file.name.replace(/[[\]\n]/g, '')}…](#upload-${++uploadCount})`,
  );
  uploads += files.length;
  editor.insertBlock(tokens.join('\n\n'), pos);
  setStatus(files.length === 1 ? 'Adding a photo…' : `Adding ${files.length} photos…`);
  const failures: string[] = [];
  // One at a time, so they keep their order.
  for (const [index, file] of files.entries()) {
    const token = tokens[index] ?? '';
    try {
      const form = new FormData();
      form.append('photos', file, file.name);
      const [image] = await api.post<IngestedImage[]>(`${postPath(slug)}/images`, form);
      editor.replaceText(token, image?.markdown ?? '');
    } catch (error) {
      editor.replaceText(token, '');
      failures.push(`Couldn’t add ${file.name}: ${message(error)}`);
    } finally {
      uploads--;
    }
  }
  await save();
  if (failures.length > 0) setStatus(failures.join(' '), 'error');
}

el.addPhotos.addEventListener('click', () => el.fileInput.click());
el.fileInput.addEventListener('change', () => {
  const files = [...(el.fileInput.files ?? [])];
  el.fileInput.value = '';
  void addPhotos(files);
});

// Photos dropped anywhere on the page go in at the cursor.
const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
document.addEventListener('dragover', (event) => {
  if (!carriesFiles(event)) return;
  event.preventDefault();
  document.body.classList.add('is-dropping');
});
document.addEventListener('dragleave', (event) => {
  if (event.relatedTarget === null) document.body.classList.remove('is-dropping');
});
document.addEventListener('drop', (event) => {
  document.body.classList.remove('is-dropping');
  if (event.defaultPrevented || !carriesFiles(event)) return;
  event.preventDefault();
  void addPhotos(photoFiles(event.dataTransfer));
});

/* Preview ---------------------------------------------------------------- */

// The preview reloads itself once Astro has picked up a save. If it hasn't
// within a few seconds, nudge it.
function expectPreview() {
  window.clearTimeout(previewTimer);
  previewTimer = window.setTimeout(() => {
    try {
      el.preview.contentWindow?.location.reload();
    } catch {
      el.preview.src = `/posts/${slug}/`;
    }
  }, 3000);
}

// After a rename, point the preview at the new address once Astro has seen
// the new folder (or it shows "not found" for a moment). The frame is
// replaced, not just pointed elsewhere: the page inside it is told to reload
// by the same change, and that reload would win over a new address.
let previewMove: number | undefined;
function movePreview() {
  window.clearTimeout(previewMove);
  previewMove = window.setTimeout(showPreviewAtSlug, 2000);
}
window.addEventListener('pilleum:content-changed', () => {
  if (previewMove !== undefined) showPreviewAtSlug();
});

function showPreviewAtSlug() {
  window.clearTimeout(previewMove);
  previewMove = undefined;
  const fresh = el.preview.cloneNode(false) as HTMLIFrameElement;
  fresh.src = `/posts/${slug}/`;
  el.preview.replaceWith(fresh);
  el.preview = fresh;
  watchPreview(fresh);
}

function syncPreviewTheme() {
  try {
    const root = el.preview.contentDocument?.documentElement;
    const theme = document.documentElement.dataset.theme;
    if (root && theme) root.dataset.theme = theme;
  } catch {
    // Not loaded yet.
  }
}

function watchPreview(frame: HTMLIFrameElement) {
  frame.addEventListener('load', () => {
    window.clearTimeout(previewTimer);
    syncPreviewTheme();
  });
}
watchPreview(el.preview);
new MutationObserver(syncPreviewTheme).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-theme'],
});

/* Write / Preview tabs (narrow screens) ---------------------------------- */

const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
function selectTab(tab: HTMLButtonElement) {
  for (const each of tabs) {
    const selected = each === tab;
    each.setAttribute('aria-selected', String(selected));
    each.tabIndex = selected ? 0 : -1;
  }
  el.workspace.dataset.tab = tab.id === 'tab-preview' ? 'preview' : 'write';
}
for (const tab of tabs) {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next = tabs[(tabs.indexOf(tab) + 1) % tabs.length];
    if (next) {
      selectTab(next);
      next.focus();
    }
  });
}

/* Keys, leaving ---------------------------------------------------------- */

document.addEventListener(
  'keydown',
  (event) => {
    if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void save({ explicit: true });
    }
  },
  { capture: true },
);

el.back.addEventListener('click', (event) => {
  if (!isDirty() && busy === 0 && uploads === 0) return;
  event.preventDefault();
  void save().then(() => {
    leaving = true;
    location.assign(el.back.href);
  });
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && isDirty()) void save({ keepalive: true });
});

window.addEventListener('beforeunload', (event) => {
  if (!leaving && (isDirty() || busy > 0 || uploads > 0)) event.preventDefault();
});

/* Start ------------------------------------------------------------------ */

grow(el.title);
grow(el.description);
renderState();
showIssues(data.errors, data.warnings);
if (!el.title.value.trim()) el.title.focus();
else editor.focus(draft ? 'end' : 'start');
document.body.dataset.ready = 'true';
