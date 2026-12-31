import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import type { Mock } from 'bun:test'
import { App } from 'obsidian'
import type { PluginManifest } from 'obsidian'
import { UpdateTimePlugin } from './plugin'
import { log, setDebugLogging } from './utils/log'

const ALL_SETTINGS = {
    ignoredFolders: ['Templates'],
    createdPropertyName: 'created',
    updatedPropertyName: 'updated',
    saveDelayInSeconds: 5
}

let warn: Mock<Console['warn']>
let debug: Mock<Console['debug']>

/** Loads the plugin settings from the given content of `data.json`. */
async function load(
    stored: unknown,
    save: () => Promise<void> = () => Promise.resolve()
): Promise<UpdateTimePlugin> {
    const plugin = new UpdateTimePlugin(new App(), {} as PluginManifest)
    Object.assign(plugin, { loadData: () => Promise.resolve(stored), saveData: save })
    await plugin.loadSettings()
    return plugin
}

/** Whether a message reaches the console now. */
function isLogOn(): boolean {
    warn.mockClear()
    log('probe', 'warn')
    return warn.mock.calls.length > 0
}

beforeEach(() => {
    warn = spyOn(console, 'warn').mockImplementation(() => undefined)
    debug = spyOn(console, 'debug').mockImplementation(() => undefined)
})

afterEach(() => {
    setDebugLogging(false)
    warn.mockRestore()
    debug.mockRestore()
})

describe('the debug mode setting', () => {
    test.each([
        ['a new install', null],
        ['settings from an older version', ALL_SETTINGS],
        ['a value that is not a boolean', { ...ALL_SETTINGS, debugModeEnabled: 'true' }],
        ['a stored false', { ...ALL_SETTINGS, debugModeEnabled: false }]
    ])('is off for %s', async (_name, stored) => {
        const plugin = await load(stored)

        expect(plugin.settings.debugModeEnabled).toBe(false)
        expect(isLogOn()).toBe(false)
    })

    test('a stored true switches the log on, the other settings stay', async () => {
        const plugin = await load({ ...ALL_SETTINGS, debugModeEnabled: true })

        expect(plugin.settings).toEqual({ ...ALL_SETTINGS, debugModeEnabled: true })
        expect(isLogOn()).toBe(true)
    })

    test('a change takes effect at once, in both directions', async () => {
        const plugin = await load(ALL_SETTINGS)

        await plugin.updateSettings((draft) => {
            draft.debugModeEnabled = true
        })
        expect(isLogOn()).toBe(true)

        await plugin.updateSettings((draft) => {
            draft.debugModeEnabled = false
        })
        expect(isLogOn()).toBe(false)
    })

    test('a change that could not be saved does not switch the log on', async () => {
        const plugin = await load({ ...ALL_SETTINGS, debugModeEnabled: false }, () =>
            Promise.reject(new Error('disk full'))
        )

        await plugin
            .updateSettings((draft) => {
                draft.debugModeEnabled = true
            })
            .catch(() => undefined)

        expect(isLogOn()).toBe(false)
    })
})
