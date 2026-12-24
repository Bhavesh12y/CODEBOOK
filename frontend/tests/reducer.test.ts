import { describe, expect, it } from 'vitest';
import { __testing } from '../src/hooks/useNotebookController';

const { reducer, initialState } = __testing;

describe('notebook reducer save bookkeeping', () => {
  it('bumps revision on notebook edits only', () => {
    const cellId = initialState.notebook.cells[0].id;
    const edited = reducer(initialState, { type: 'SET_CELL_SOURCE', cellId, source: 'int x = 1;' });
    expect(edited.revision).toBe(initialState.revision + 1);
    const selected = reducer(edited, { type: 'SELECT_CELL', cellId });
    expect(selected.revision).toBe(edited.revision);
  });

  it('keeps edits made while a save was in flight', () => {
    const cellId = initialState.notebook.cells[0].id;
    const a = reducer(initialState, { type: 'SET_CELL_SOURCE', cellId, source: 'first' });
    const savedSnapshot = { ...a.notebook, id: 'nb-1', version: 2 };
    const startedAt = a.revision;
    // user keeps typing before the save response arrives
    const b = reducer(a, { type: 'SET_CELL_SOURCE', cellId, source: 'second' });
    const done = reducer(b, { type: 'SAVE_COMPLETED', revision: startedAt, saved: savedSnapshot });
    expect(done.notebook.cells[0].source).toBe('second');
    expect(done.notebook.id).toBe('nb-1');
    expect(done.dirty).toBe(true);
  });

  it('clears dirty when nothing changed during the save', () => {
    const cellId = initialState.notebook.cells[0].id;
    const a = reducer(initialState, { type: 'SET_CELL_SOURCE', cellId, source: 'x' });
    const done = reducer(a, { type: 'SAVE_COMPLETED', revision: a.revision, saved: { ...a.notebook, id: 'nb-1' } });
    expect(done.dirty).toBe(false);
    expect(done.notebook.id).toBe('nb-1');
  });
});
