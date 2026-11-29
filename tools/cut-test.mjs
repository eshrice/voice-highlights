import { removeBackground } from '@imgly/background-removal-node';
import { writeFile } from 'node:fs/promises';

const blob = await removeBackground('assets/raw/c0.png');
const buf = Buffer.from(await blob.arrayBuffer());
await writeFile('assets/raw/c0-cut.png', buf);
console.log('c0-cut.png', buf.length, 'байт');
