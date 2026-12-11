/**
 * Topic chips. Type a topic and press Enter or comma (or pick one the site
 * already uses); Backspace in the empty box removes the last one.
 */
import { slugify } from '../../../src/lib/slug.ts';

export interface Topics {
  readonly value: string[];
  set(next: string[]): void;
}

export function createTopics(
  root: HTMLElement,
  options: { initial: string[]; onChange: () => void },
): Topics {
  const list = root.querySelector<HTMLUListElement>('[data-chips]')!;
  const input = root.querySelector<HTMLInputElement>('input')!;
  let values = [...options.initial];

  function changed() {
    render();
    options.onChange();
  }

  function render() {
    list.replaceChildren(
      ...values.map((topic) => {
        const chip = document.createElement('li');
        chip.className = 'chip';
        const label = document.createElement('span');
        label.textContent = topic;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'chip__remove';
        remove.setAttribute('aria-label', `Remove ${topic}`);
        remove.textContent = '×';
        remove.addEventListener('click', () => {
          values = values.filter((value) => value !== topic);
          changed();
          input.focus();
        });
        chip.append(label, remove);
        return chip;
      }),
    );
  }

  function commit(): boolean {
    const topic = slugify(input.value);
    input.value = '';
    if (!topic || values.includes(topic)) return false;
    values = [...values, topic];
    changed();
    return true;
  }

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ',') {
      if (input.value.trim() || event.key === ',') event.preventDefault();
      commit();
    } else if (event.key === 'Backspace' && input.value === '' && values.length > 0) {
      values = values.slice(0, -1);
      changed();
    }
  });
  // Picking a suggestion from the list adds it straight away.
  input.addEventListener('input', (event) => {
    if (!(event instanceof InputEvent) || event.inputType === 'insertReplacementText') commit();
  });
  input.addEventListener('blur', () => {
    if (input.value.trim()) commit();
  });

  render();
  return {
    get value() {
      return values;
    },
    set(next: string[]) {
      values = [...next];
      render();
    },
  };
}
