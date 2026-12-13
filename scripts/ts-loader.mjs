/**
 * Cargador mínimo de módulos TypeScript para scripts (sin dependencias
 * nuevas): transpila con el paquete `typescript` ya presente y
 * reescribe los imports relativos a los archivos transpilados.
 */
import { readFileSync, mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = mkdtempSync(join(tmpdir(), 'entrevelo-ts-'));
const cache = new Map();

const resolveRelative = (fromFile, specifier) => {
    const base = resolve(dirname(fromFile), specifier);
    for (const candidate of [base + '.ts', base + '.tsx', join(base, 'index.ts')]) {
        if (existsSync(candidate)) return candidate;
    }
    return null;
};

export async function importTs(relPath) {
    const absPath = resolve(repoRoot, relPath);
    if (cache.has(absPath)) return import(pathToFileURL(cache.get(absPath)).href);

    const source = readFileSync(absPath, 'utf8');
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: {
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ES2020,
            jsx: ts.JsxEmit.ReactJSX,
        },
        fileName: absPath,
    });

    // Reescribir imports relativos a los .mjs transpilados (recursivo).
    const specifiers = new Set();
    for (const match of outputText.matchAll(/(?:from\s+|import\s*\(\s*)['"](\.[^'"]+)['"]/g)) {
        specifiers.add(match[1]);
    }
    let rewritten = outputText;
    for (const specifier of specifiers) {
        const target = resolveRelative(absPath, specifier);
        if (!target) continue;
        const targetRel = target.slice(repoRoot.length + 1);
        await importTs(targetRel);
        const targetOut = cache.get(target);
        rewritten = rewritten.split(`'${specifier}'`).join(`'${pathToFileURL(targetOut).href}'`);
        rewritten = rewritten.split(`"${specifier}"`).join(`"${pathToFileURL(targetOut).href}"`);
    }

    const outFile = join(outDir, relPath.replace(/[\\/]/g, '_') + '.mjs');
    writeFileSync(outFile, rewritten);
    cache.set(absPath, outFile);
    return import(pathToFileURL(outFile).href);
}
