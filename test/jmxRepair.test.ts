import { describe, expect, it } from 'vitest';
import { applyEdits, hasEdit, repairPrompt } from '../src/editors/jmxRepair';

const edit = (find: string, replacement: string) =>
  `<<<<<<< FIND\n${find}\n=======\n${replacement && `${replacement}\n`}>>>>>>> REPLACE`;
const text = '<a>\n  <b><c/></x>\n</a>\n';

describe('applyEdits', () => {
  it('changes only the quoted text', () => {
    expect(applyEdits(text, `Closed the tag.\n\`\`\`\n${edit('</x>', '</b>')}\n\`\`\``)).toBe('<a>\n  <b><c/></b>\n</a>\n');
    expect(applyEdits(text, edit('</x>', ''))).toBe('<a>\n  <b><c/>\n</a>\n');
    expect(applyEdits(text, `${edit('<a>', '<A>')}\n${edit('</a>', '</A>')}`)).toBe('<A>\n  <b><c/></x>\n</A>\n');
  });

  it('accepts the tagged form that smaller models use', () => {
    const fixed = '<a>\n  <b><c/></b>\n</a>\n';
    expect(applyEdits(text, 'Fixed typo.\n\n<FIND></x>\n<REPLACE></b>')).toBe(fixed);
    expect(applyEdits(text, '<next>Run it?</next>\nFIND: </x>\nREPLACE: </b>')).toBe(fixed);
    expect(applyEdits(text, 'Misspelled.\n\nFIND: `</x>`\nREPLACE: `</b>`')).toBe(fixed);
    expect(applyEdits(text, '<FIND></x></FIND>\n<REPLACE></b></REPLACE>')).toBe(fixed);
    expect(applyEdits(text, '<FIND>\n<a>\n  <b>\n</FIND>\n<REPLACE>\n<a>\n  <B>\n</REPLACE>')).toContain('<B><c/></x>');
  });

  it('does not turn an unclosed replacement on the next line into a deletion', () => {
    expect(() => applyEdits(text, '<FIND></x>\n<REPLACE>\n</b>')).toThrow(/does not contain a fix/);
  });

  it('inserts replacement text literally', () => {
    expect(applyEdits(text, edit('</x>', '$&${x}</b>'))).toContain('$&${x}</b>');
  });

  it('rejects cut-off, unknown and ambiguous edits', () => {
    expect(() => applyEdits(text, '<<<<<<< FIND\n</x>\n=======\n</')).toThrow(/incomplete/);
    expect(() => applyEdits(text, `${edit('<a>', '<A>')}\n<<<<<<< FIND\n</a>`)).toThrow(/incomplete/);
    expect(() => applyEdits(text, 'I cannot help.')).toThrow(/does not contain a fix/);
    expect(() => applyEdits(text, edit('<z/>', ''))).toThrow(/not found/);
    expect(() => applyEdits('<b/><b/>', edit('<b/>', ''))).toThrow(/more than once/);
  });
});

describe('hasEdit', () => {
  it('tells an edit from an ordinary reply', () => {
    expect(hasEdit(edit('</x>', '</b>'))).toBe(true);
    expect(hasEdit('Thread count sets the number of users.')).toBe(false);
    expect(repairPrompt('<a>', 'Broken').endsWith('Excerpt:\n<a>')).toBe(true);
  });
});
