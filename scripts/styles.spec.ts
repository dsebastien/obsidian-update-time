import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { $ } from 'bun'
import { PLUGIN_ID, STYLES_SRC } from './build'

// Shared with the sibling plugins, so these two carry no plugin prefix.
const SHARED_CLASSES = ['.settings-stack', '.support-header-margin']

/**
 * Obsidian loads a plugin's stylesheet into the whole app, so every rule in it
 * must target an element of this plugin. Issue #24: Tailwind's reset
 * (Preflight) removed the list markers from the PDF export of every note.
 */
describe('built stylesheet', () => {
    let outDir = ''
    let css = ''

    beforeAll(async () => {
        outDir = await mkdtemp(join(tmpdir(), 'update-time-styles-'))
        const outFile = join(outDir, 'styles.css')
        await $`bunx @tailwindcss/cli -i ${STYLES_SRC} -o ${outFile}`.quiet()
        css = await Bun.file(outFile).text()
    }, 60_000)

    afterAll(async () => {
        await rm(outDir, { recursive: true, force: true })
    })

    test('does not contain the Tailwind reset', () => {
        expect(css.includes('list-style')).toBe(false)
        expect(/@layer base\s*\{/.test(css)).toBe(false)
    })

    test('targets only elements of this plugin', () => {
        // Tailwind's `@layer properties` fallback only declares its own
        // `--tw-*` variables on `*`, so it styles nothing.
        const rules = css
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/@layer properties\s*\{[\s\S]*?\n\}/g, '')
        const selectors = [...rules.matchAll(/([^{};]+)\{/g)]
            .map((match) => (match[1] ?? '').trim())
            .filter((selector) => !selector.startsWith('@'))
            .flatMap((selector) => selector.split(','))
            .map((selector) => selector.trim())

        expect(selectors.length).toBeGreaterThan(0)
        expect(
            selectors.filter(
                (selector) =>
                    !selector.startsWith(`.${PLUGIN_ID}-`) && !SHARED_CLASSES.includes(selector)
            )
        ).toEqual([])
    })
})
