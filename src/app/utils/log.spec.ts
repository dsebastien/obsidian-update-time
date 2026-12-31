import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import type { Mock } from 'bun:test'
import { LOG_PREFIX, log, setDebugLogging } from './log'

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

describe('log', () => {
    test('is silent by default, errors included', () => {
        log('a')
        log('b', 'debug')
        log('c', 'info')
        log('d', 'warn')
        log('e', 'error', new Error('x'))

        expect(debug).not.toHaveBeenCalled()
        expect(warn).not.toHaveBeenCalled()
        expect(error).not.toHaveBeenCalled()
    })

    test('writes the message and its data at the matching level when it is on', () => {
        const cause = new Error('x')
        setDebugLogging(true)

        log('a')
        log('b', 'debug', 1, 2)
        log('c', 'info')
        log('d', 'warn', cause)
        log('e', 'error', cause)

        expect(debug.mock.calls).toEqual([
            [`${LOG_PREFIX} a`],
            [`${LOG_PREFIX} b`, 1, 2],
            [`${LOG_PREFIX} c`]
        ])
        expect(warn.mock.calls).toEqual([[`${LOG_PREFIX} d`, cause]])
        expect(error.mock.calls).toEqual([[`${LOG_PREFIX} e`, cause]])
    })

    test('is silent again when it is switched off', () => {
        setDebugLogging(true)
        setDebugLogging(false)

        log('a', 'error')

        expect(error).not.toHaveBeenCalled()
    })
})
