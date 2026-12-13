import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

export const CACHE_DIR = join(here, '.cache');
export const OUTPUT_DIR = join(here, '..', 'public', 'data');
