// Writes the Learn lessons as JSON so tools/learn/verify_content.py can run them.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { ALL_TOPICS } from '../../frontend/src/learn/content/basics';

const target = process.argv[2] ?? '.tmp/learn-content.json';
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, JSON.stringify(ALL_TOPICS, null, 1));
console.log(`${ALL_TOPICS.length} topics -> ${target}`);
