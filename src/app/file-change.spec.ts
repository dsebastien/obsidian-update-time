import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import type { Mock } from 'bun:test'
import { FakeVault } from '../test-fake-vault'
import type { FakeNote } from '../test-fake-vault'
import type { PluginSettings } from './types'
import { setDebugLogging } from './utils/log'

/**
 * The real path of a change: `modify` event, debounce, `processFile`,
 * `processFrontMatter`, and the `modify` event of the plugin's own write.
 * Issue #6: `updated` gets its first value, and later edits do not move it.
 */

const SECOND = 1000
const MINUTE = 60 * SECOND

const originalZone = process.env['TZ']

afterEach(() => {
    if (undefined === originalZone) {
        delete process.env['TZ']
    } else {
        process.env['TZ'] = originalZone
    }
})

/** A vault at 13:59 with the front matter of a note, `created` included. */
async function openNote(
    frontMatter: Record<string, unknown>,
    settings: Partial<PluginSettings> = {}
): Promise<{ vault: FakeVault; note: FakeNote }> {
    const vault = new FakeVault(new Date('2024-07-16T13:59:00'))
    await vault.start(settings)
    const note = vault.addNote('Notes/meeting.md', { created: '2024-07-16', ...frontMatter })
    return { vault, note }
}

/** An edit 12 minutes later, at 14:11, and time for the plugin to react. */
async function editAt1411(vault: FakeVault, note: FakeNote): Promise<void> {
    await vault.clock.advance(12 * MINUTE)
    vault.edit(note)
    await vault.clock.advance(10 * SECOND)
}

describe('a later edit moves `updated`', () => {
    test.each([
        ['as the plugin writes it', '2024-07-16T13:59'],
        ['with seconds, as the "Date & time" field writes it', '2024-07-16T13:59:00'],
        ['a date without a time', '2024-07-16'],
        ['another format', '16/07/2024 13:59'],
        ['an offset', '2024-07-16T13:59:00+09:00'],
        ['an empty property', null],
        ['no property', undefined],
        ['a list of one', ['2024-07-16T13:59']],
        ['a number', 2024],
        ['an empty list', []],
        ['a list with an empty item', [null]],
        ['an empty object', {}],
        ['a number beyond every date', 1e20]
    ])('%s', async (_name, updated) => {
        const { vault, note } = await openNote({ updated })

        await editAt1411(vault, note)

        expect(note.frontMatter['updated']).toBe('2024-07-16T14:11')
        expect(note.frontMatter['created']).toBe('2024-07-16')
    })

    test.each(['Asia/Tokyo', 'America/New_York'])('in the time zone %s', async (zone) => {
        process.env['TZ'] = zone
        const { vault, note } = await openNote({ updated: '2024-07-16T13:59' })
        expect(vault.clock.now).not.toBe(Date.UTC(2024, 6, 16, 13, 59))

        await editAt1411(vault, note)

        expect(note.frontMatter['updated']).toBe('2024-07-16T14:11')
    })
})

describe('a later edit leaves a list or an object alone', () => {
    test.each([
        ['a history of dates', ['2023-01-01', '2024-07-16']],
        ['a list of links', ['[[2024-07-15]]', '[[2024-07-16]]']],
        ['a list of texts', ['meeting', 'project']],
        ['a list of numbers', [1, 2]],
        ['a list with one text', ['note 12']],
        ['an object', { first: '2023-01-01', last: '2024-07-16' }],
        ['an object with a key and no value', { first: null }]
    ])('%s', async (_name, value) => {
        const { vault, note } = await openNote({ created: value, updated: value })

        await editAt1411(vault, note)

        expect(note.frontMatter).toEqual({ created: value, updated: value })
        expect(vault.pluginWrites).toBe(0)
    })
})

describe('the plugin does not open a note for writing', () => {
    test('when nothing would change', async () => {
        const { vault, note } = await openNote({ updated: '2024-07-16T14:11' })

        await editAt1411(vault, note)

        expect(vault.frontMatterOpens).toBe(0)
    })

    test('while the edits go on, only after a pause', async () => {
        const { vault, note } = await openNote({ updated: '2024-07-16T13:59' })

        await vault.clock.advance(12 * MINUTE)
        for (let i = 0; i < 10; i += 1) {
            vault.edit(note)
            await vault.clock.advance(1.5 * SECOND)
        }
        expect(vault.frontMatterOpens).toBe(0)

        await vault.clock.advance(10 * SECOND)
        expect(vault.frontMatterOpens).toBe(1)
    })

    test.each([
        ['a canvas', 'Notes/board.canvas', 'text'],
        ['Canvas.md', 'Notes/Canvas.md', 'text'],
        ['an empty note', 'Notes/empty.md', ' \n']
    ])('that is %s', async (_name, path, text) => {
        const { vault } = await openNote({})
        vault.text = text
        const other = vault.addNote(path, {})

        await editAt1411(vault, other)

        expect(vault.frontMatterOpens).toBe(0)
    })
})

describe('edits around a write of the plugin', () => {
    test('each of several edits moves `updated`, with one write each', async () => {
        const { vault, note } = await openNote({ updated: '2024-07-16T13:59' })

        for (const expected of ['14:02', '14:05', '14:08', '14:11']) {
            await vault.clock.advance(3 * MINUTE)
            vault.edit(note)
            await vault.clock.advance(10 * SECOND)
            expect(note.frontMatter['updated']).toBe(`2024-07-16T${expected}`)
        }
        expect(vault.pluginWrites).toBe(4)
    })

    test('a save delay above one minute neither blocks nor repeats the write', async () => {
        const { vault, note } = await openNote(
            { updated: '2024-07-16T13:59' },
            { saveDelayInSeconds: 90 }
        )

        await vault.clock.advance(12 * MINUTE)
        vault.edit(note)
        await vault.clock.advance(20 * MINUTE)

        expect(note.frontMatter['updated']).toBe('2024-07-16T14:11')
        expect(vault.pluginWrites).toBe(1)
    })

    test('an edit during the write is not taken for the echo of that write', async () => {
        const { vault, note } = await openNote(
            { updated: '2024-07-16T13:59' },
            { saveDelayInSeconds: 90 }
        )
        vault.writeMs = 500

        await vault.clock.advance(12 * MINUTE)
        vault.edit(note)
        // The write of the plugin starts 90 seconds after the edit landed.
        await vault.clock.advance(90 * SECOND + 600)
        expect(vault.pluginWrites).toBe(1)
        vault.edit(note)
        await vault.clock.advance(20 * MINUTE)

        expect(note.frontMatter['updated']).toBe('2024-07-16T14:12')
    })

    test('a metadata cache one minute behind does not block the write', async () => {
        const { vault, note } = await openNote({ updated: '2024-07-16T13:59' })
        vault.cacheLagMs = MINUTE

        await vault.clock.advance(10 * MINUTE + 30 * SECOND)
        vault.edit(note)
        await vault.clock.advance(90 * SECOND)
        vault.edit(note)
        await vault.clock.advance(10 * SECOND)

        expect(note.frontMatter['updated']).toBe('2024-07-16T14:11')
    })

    test('the edit after a failed write moves `updated`', async () => {
        const { vault, note } = await openNote({ updated: '2024-07-16T13:59' })
        vault.failures.push(new Error('EBUSY: resource busy or locked'))

        await vault.clock.advance(6 * MINUTE)
        vault.edit(note)
        await vault.clock.advance(6 * MINUTE)
        expect(note.frontMatter['updated']).toBe('2024-07-16T13:59')
        vault.edit(note)
        await vault.clock.advance(10 * SECOND)

        expect(note.frontMatter['updated']).toBe('2024-07-16T14:11')
    })
})

describe('with the debug mode on, the console says what happened', () => {
    let debug: Mock<Console['debug']>
    let warn: Mock<Console['warn']>
    let error: Mock<Console['error']>

    beforeEach(() => {
        debug = spyOn(console, 'debug').mockImplementation(() => undefined)
        warn = spyOn(console, 'warn').mockImplementation(() => undefined)
        error = spyOn(console, 'error').mockImplementation(() => undefined)
    })

    afterEach(() => {
        setDebugLogging(false)
        debug.mockRestore()
        warn.mockRestore()
        error.mockRestore()
    })

    /** The debug messages about the note, with their data. */
    function messages(): string[] {
        return debug.mock.calls
            .map((call) => call.map((part) => JSON.stringify(part)).join(' '))
            .filter((line) => line.includes('Notes/meeting.md'))
    }

    test.each([
        ['an alias that does not exist', new ReferenceError('Unresolved alias: important')],
        ['a locked file', new Error('EBUSY: resource busy or locked')]
    ])('an error of the write: %s', async (_name, cause) => {
        const { vault, note } = await openNote(
            { updated: '2024-07-16T13:59' },
            { debugModeEnabled: true }
        )
        vault.failures.push(cause)

        await editAt1411(vault, note)

        expect(error).toHaveBeenCalledTimes(1)
        expect(error.mock.calls[0]?.[0]).toContain('[Notes/meeting.md]')
        expect(error.mock.calls[0]?.[1]).toBe(cause)
        expect(note.frontMatter['updated']).toBe('2024-07-16T13:59')
    })

    test('an error of the read before the write', async () => {
        const { vault, note } = await openNote(
            { updated: '2024-07-16T13:59' },
            { debugModeEnabled: true }
        )
        const cause = new Error('EBUSY: resource busy or locked')
        vault.readFailures.push(cause)

        await editAt1411(vault, note)

        expect(error).toHaveBeenCalledTimes(1)
        expect(error.mock.calls[0]?.[0]).toContain('[Notes/meeting.md]')
        expect(error.mock.calls[0]?.[1]).toBe(cause)
    })

    test('malformed front matter stays a warning', async () => {
        const { vault, note } = await openNote({}, { debugModeEnabled: true })
        const cause = Object.assign(new Error('Missing closing quote'), { name: 'YAMLParseError' })
        vault.failures.push(cause)

        await editAt1411(vault, note)

        expect(warn).toHaveBeenCalledTimes(1)
        expect(warn.mock.calls[0]?.[0]).toContain('[Notes/meeting.md]')
        expect(warn.mock.calls[0]?.[1]).toBe(cause)
        expect(error).not.toHaveBeenCalled()
    })

    test('a write, and the echo of that write', async () => {
        const { vault, note } = await openNote(
            { updated: '2024-07-16T13:59' },
            { debugModeEnabled: true }
        )

        await editAt1411(vault, note)

        const [write, echo, ...rest] = messages()
        expect(write).toContain('Updated')
        expect(write).toContain('"before":"2024-07-16T13:59"')
        expect(write).toContain('"modified":"2024-07-16T14:11"')
        expect(echo).toContain('own write')
        expect(rest).toEqual([])
    })

    test('nothing to change, with the value that holds `updated` back', async () => {
        const { vault, note } = await openNote(
            { updated: '2024-07-16T14:11' },
            { debugModeEnabled: true }
        )

        await editAt1411(vault, note)

        expect(messages()).toHaveLength(1)
        expect(messages()[0]).toContain('Nothing to change')
        expect(messages()[0]).toContain('"updated":"2024-07-16T14:11"')
        expect(messages()[0]).toContain('"modified":"2024-07-16T14:11"')
    })

    test('nothing to change, when only the metadata cache was behind', async () => {
        const { vault, note } = await openNote(
            { updated: '2024-07-16T13:59' },
            { debugModeEnabled: true }
        )
        vault.cacheLagMs = MINUTE
        await editAt1411(vault, note)
        debug.mockClear()

        vault.edit(note)
        await vault.clock.advance(10 * SECOND)

        expect(vault.pluginWrites).toBe(1)
        expect(messages()).toHaveLength(1)
        expect(messages()[0]).toContain('Nothing to change')
        // The same data as when the cache already showed it.
        expect(debug.mock.calls[0]?.[1]).toEqual({
            updated: '2024-07-16T14:11',
            modified: '2024-07-16T14:11'
        })
    })

    test('a note in an excluded folder', async () => {
        const { vault, note } = await openNote(
            {},
            { debugModeEnabled: true, ignoredFolders: ['Notes'] }
        )

        await editAt1411(vault, note)

        expect(messages()).toHaveLength(1)
        expect(messages()[0]).toContain('Skipped')
    })

    test('a file without a creation time', async () => {
        const { vault, note } = await openNote({}, { debugModeEnabled: true })
        note.file.stat.ctime = 0

        await editAt1411(vault, note)

        expect(messages()).toHaveLength(1)
        expect(messages()[0]).toContain('"ctime":0')
    })

    test('that it leaves a list or an object alone, also when it adds `created`', async () => {
        const updated = ['2023-01-01', '2024-07-15']
        const { vault, note } = await openNote({ updated }, { debugModeEnabled: true })
        debug.mockClear()

        await editAt1411(vault, note)

        expect(messages()).toHaveLength(1)
        expect(messages()[0]).toContain('Left a list or an object alone in [Notes/meeting.md]')
        expect(debug.mock.calls[0]?.[1]).toEqual({ updated, modified: '2024-07-16T14:11' })

        debug.mockClear()
        delete note.frontMatter['created']
        await editAt1411(vault, note)

        expect(note.frontMatter).toEqual({ created: '2024-07-16T13:59', updated })
        expect(messages()[0]).toContain('Left a list or an object alone in [Notes/meeting.md]')
        expect(messages().join()).not.toContain('Updated')
    })

    test('nothing at all while the debug mode is off', async () => {
        const { vault, note } = await openNote({ updated: '2024-07-16T13:59' })
        vault.failures.push(new Error('EBUSY: resource busy or locked'))

        await editAt1411(vault, note)

        expect(debug).not.toHaveBeenCalled()
        expect(error).not.toHaveBeenCalled()
    })
})
