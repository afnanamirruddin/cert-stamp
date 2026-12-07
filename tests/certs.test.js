// node --test tests/
import { test } from 'node:test';
import { cases } from './cases.js';

for (const c of cases) test(c.name, c.fn);
