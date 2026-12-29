import { readFileSync } from 'node:fs';
import ts from 'typescript';

// The real photo identity rules with a plain 'Image' element, for component tests.
const identity = {};
new Function('exports', ts.transpileModule(readFileSync('src/lib/media/image-cache-key.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(identity);
export const imageCacheKeyModule = identity;
export const cachedImageStub = { CachedImage: 'Image', photoIdentity: identity.photoIdentity };
