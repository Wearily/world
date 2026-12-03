// Every discovery has an icon of its own (no generic spark in the Knowledge modal).
import { describe, expect, it } from 'vitest';
import { ALL_KNOWLEDGE } from '../src/sim/knowledge';
import { ICON_KINDS, KNOWLEDGE_ICON } from '../src/ui/icons';

describe('icons', () => {
  it('every discovery maps to its own drawn icon', () => {
    const kinds = new Set(ICON_KINDS());
    const used = new Set<string>();
    for (const k of ALL_KNOWLEDGE) {
      const kind = KNOWLEDGE_ICON[k.key];
      expect(kind, k.key).toBeTruthy();
      expect(kinds.has(kind), k.key).toBe(true);
      expect(used.has(kind), k.key).toBe(false);
      used.add(kind);
    }
  });
});
