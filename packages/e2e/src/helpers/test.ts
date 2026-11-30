import { expect, mergeTests } from '@playwright/test';
import { test as focusGuard } from './focus-guard.js';
import { test as tableInvariants } from './table-invariants.js';

// Scenarios take `test` from here rather than @playwright/test: after each
// one, the notes table must still keep its invariants and no action may have
// left focus on <body>.
export const test = mergeTests(tableInvariants, focusGuard);

export { expect };
