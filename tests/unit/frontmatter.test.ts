import { describe, expect, it } from 'vitest';
import {
  joinFile,
  newYaml,
  splitFile,
  toEditable,
  updateYaml,
  versionOf,
  yamlToObject,
  type EditableFrontmatter,
} from '../../src/lib/store/frontmatter.ts';

const base: EditableFrontmatter = {
  title: 'On grain and waiting',
  date: '2026-12-11',
  topics: ['film', 'life'],
  description: 'One quiet sentence.',
  draft: true,
};

describe('splitFile / joinFile', () => {
  it('round-trips a typical file byte for byte', () => {
    const source =
      '---\ntitle: Hello\ndraft: true\n---\n\nBody line one.\n\n  Indented, trailing spaces.  \n';
    const parts = splitFile(source);
    expect(parts.yaml).toBe('title: Hello\ndraft: true\n');
    expect(parts.separator).toBe('\n');
    expect(parts.body).toBe('Body line one.\n\n  Indented, trailing spaces.  \n');
    expect(joinFile(parts.yaml, parts.body, parts.separator)).toBe(source);
  });

  it('keeps a body that starts right after the fence', () => {
    const source = '---\ntitle: x\n---\nNo blank line.';
    const parts = splitFile(source);
    expect(parts.separator).toBe('');
    expect(joinFile(parts.yaml, parts.body, parts.separator)).toBe(source);
  });

  it('handles empty frontmatter and CRLF bodies', () => {
    const empty = splitFile('---\n---\n\nHi');
    expect(empty).toMatchObject({ yaml: '', body: 'Hi', hasFrontmatter: true });
    const crlf = '---\r\ntitle: x\r\n---\r\n\r\nLine\r\nTwo\r\n';
    expect(splitFile(crlf).body).toBe('Line\r\nTwo\r\n');
  });

  it('treats a file without fences as all body', () => {
    expect(splitFile('Just text\n---\nmore')).toMatchObject({
      hasFrontmatter: false,
      body: 'Just text\n---\nmore',
    });
  });

  it('does not end the frontmatter at a --- inside a value', () => {
    const source = '---\ntitle: "a --- b"\n---\nBody\n---\nnot frontmatter\n';
    const parts = splitFile(source);
    expect(yamlToObject(parts.yaml)).toEqual({ title: 'a --- b' });
    expect(parts.body).toBe('Body\n---\nnot frontmatter\n');
  });
});

describe('newYaml', () => {
  it('writes keys in the canonical order, topics in flow style', () => {
    expect(newYaml(base)).toBe(
      'title: On grain and waiting\ndate: 2026-12-11\ntopics: [film, life]\ndescription: One quiet sentence.\ndraft: true\n',
    );
  });

  it('leaves out empty optional keys', () => {
    expect(newYaml({ title: '', date: null, topics: [], description: '', draft: true })).toBe(
      'title: ""\ndraft: true\n',
    );
  });

  it('quotes values that would otherwise change meaning', () => {
    const yaml = newYaml({ ...base, title: 'Notes: part 2', description: 'true' });
    expect(yamlToObject(yaml)).toMatchObject({ title: 'Notes: part 2', description: 'true' });
  });
});

describe('updateYaml', () => {
  it('returns the original text untouched when nothing changed', () => {
    const yaml =
      'title:   On grain and waiting   # spacing kept\ndate: 2026-12-11\ntopics: [film, life]\ndescription: One quiet sentence.\ndraft: true\n';
    expect(updateYaml(yaml, base)).toBe(yaml);
  });

  it('keeps unknown keys, their order and comments', () => {
    const yaml = '# my note\ntitle: Old\nmood: calm # keep me\ndraft: true\n';
    const out = updateYaml(yaml, {
      ...base,
      title: 'New',
      topics: [],
      description: '',
      date: null,
    });
    expect(out).toBe('# my note\ntitle: New\nmood: calm # keep me\ndraft: true\n');
  });

  it('inserts new keys after the known keys that precede them', () => {
    const yaml = 'title: Hi\nmood: calm\ndraft: true\n';
    const out = updateYaml(yaml, { ...base, title: 'Hi', draft: false });
    expect(out).toBe(
      'title: Hi\ndate: 2026-12-11\ntopics: [film, life]\ndescription: One quiet sentence.\nmood: calm\ndraft: false\n',
    );
  });

  it('removes keys that were emptied', () => {
    const yaml = 'title: Hi\ndate: 2026-12-11\ntopics: [film]\ndescription: Words\ndraft: false\n';
    const out = updateYaml(yaml, {
      title: 'Hi',
      date: '2026-12-11',
      topics: [],
      description: '',
      draft: false,
    });
    expect(out).toBe('title: Hi\ndate: 2026-12-11\ndraft: false\n');
  });
});

describe('toEditable', () => {
  it('fills every key and normalises loose values', () => {
    expect(
      toEditable({ title: 2026, topics: 'Film, Life', date: new Date(Date.UTC(2026, 0, 5)) }),
    ).toEqual({
      title: '2026',
      date: '2026-01-05',
      topics: ['film', 'life'],
      description: '',
      draft: false,
    });
  });
});

describe('versionOf', () => {
  it('changes with content and is stable otherwise', () => {
    expect(versionOf('a')).toBe(versionOf('a'));
    expect(versionOf('a')).not.toBe(versionOf('b'));
    expect(versionOf('a')).toMatch(/^[0-9a-f]{16}$/);
  });
});
