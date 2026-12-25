import { describe, expect, it } from 'vitest';
import { contentFiles, parseYaml, readContent } from '../../scripts/content';
import { readFileSync } from 'node:fs';
import { appendYaml, setYaml } from './yaml-edit';

const text = `name: Stick  # keep me
notes: A long note that
  wraps over two lines
hardware:
  axes:
    - name: X
      resolution_bits: 16
prices:
- kind: official
  region: EU
  amount: 100
- region: UK
  amount: 90

status: current
`;

describe('YAML edits', () => {
  it('changes only the addressed value', () => {
    expect(setYaml(text, ['prices', 0, 'amount'], 80)).toBe(text.replace('amount: 100', 'amount: 80'));
    expect(setYaml(text, ['hardware', 'axes', 0, 'resolution_bits'], 14)).toBe(text.replace('bits: 16', 'bits: 14'));
    expect(setYaml(text, ['name'], 'Grip')).toBe(text.replace('Stick', 'Grip'));
  });
  it('adds and removes keys and items', () => {
    expect(setYaml(text, ['prices', 1, 'verified'], '2026-12-23')).toBe(text.replace('amount: 90', "amount: 90\n  verified: '2026-12-23'"));
    expect(setYaml(text, ['prices', 0, 'kind'], undefined)).toBe(text.replace('- kind: official\n  region: EU', '- region: EU'));
    expect(setYaml(text, ['prices', 0], undefined)).toBe(text.replace('- kind: official\n  region: EU\n  amount: 100\n', ''));
    expect(parseYaml(appendYaml(text, ['prices'], { region: 'US', amount: 70 })).prices).toHaveLength(3);
    expect(parseYaml(appendYaml(text, ['tags'], 'new')).tags).toEqual(['new']);
  });
  it('handles inline lists and refuses edits that would break an anchor', () => {
    expect(parseYaml(setYaml('tags: [a, b, c]\n', ['tags', 1], undefined))).toEqual({ tags: ['a', 'c'] });
    const shared = 'sources: &s\n- one\nmore: *s\n';
    expect(() => setYaml(shared, ['sources'], ['two'])).toThrow(/by hand|alias/i);
  });
  it('refuses a path that does not exist', () => {
    expect(() => setYaml(text, ['prices', 5, 'amount'], 1)).toThrow(/not found/);
  });
  it('leaves every other value of every product intact', () => {
    for (const file of [...contentFiles('src/content/components'), ...contentFiles('src/content/bundles')]) {
      const source = readFileSync(file, 'utf8'), data = readContent(file);
      expect(parseYaml(setYaml(source, ['name'], 'Changed'))).toEqual({ ...data, name: 'Changed' });
      if (data.prices?.length) expect(parseYaml(setYaml(source, ['prices', 0, 'amount'], 1)).prices).toEqual([{ ...data.prices[0], amount: 1 }, ...data.prices.slice(1)]);
    }
  }, 30_000);
});
