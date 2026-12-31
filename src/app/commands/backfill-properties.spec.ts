import { expect, spyOn, test } from 'bun:test'
import { FakeVault } from '../../test-fake-vault'
import { setDebugLogging } from '../utils/log'
import { runBackfillProperties } from './backfill-properties'

test('the backfill fills empty notes, and leaves lists and excluded folders alone', async () => {
    const debug = spyOn(console, 'debug').mockImplementation(() => undefined)
    const history = ['2023-01-01', '2024-07-16']
    const vault = new FakeVault(new Date('2024-07-16T13:59:00'))
    await vault.start({ ignoredFolders: ['Templates'], debugModeEnabled: true })
    const missing = vault.addNote('Notes/missing.md', {})
    const list = vault.addNote('Notes/list.md', { created: '2023-01-01', updated: history })
    const excluded = vault.addNote('Templates/note.md', {})
    debug.mockClear()

    const run = runBackfillProperties(vault.plugin)
    await vault.clock.advance(1000)

    expect(await run).toEqual({ total: 3, processed: 2, updated: 1, skipped: 1, errors: 0 })
    expect(missing.frontMatter['updated']).toBe('2024-07-16T13:59')
    expect(list.frontMatter['updated']).toEqual(history)
    expect(excluded.frontMatter).toEqual({})
    const left = debug.mock.calls.map(String).filter((line) => line.includes('alone'))
    expect(left).toHaveLength(1)
    expect(left[0]).toContain('left a list or an object alone in [Notes/list.md]')

    debug.mockRestore()
    setDebugLogging(false)
})
