import * as pluginManifest from '../../../manifest.json'

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export const LOG_SEPARATOR = '--------------------------------------------------------'
export const LOG_PREFIX = `${pluginManifest.name}:`

let isDebugLoggingOn = false

/**
 * Switch the console output of `log` on or off. The plugin calls this with the
 * `debugModeEnabled` setting.
 * @param enabled
 */
export const setDebugLogging = (enabled: boolean): void => {
    isDebugLoggingOn = enabled
}

/**
 * Log a message. Silent, errors included, unless the debug mode is on: the
 * review of the community catalog flags console output in normal operation.
 * @param message
 * @param level
 * @param data
 */
export const log = (message: string, level?: LogLevel, ...data: unknown[]): void => {
    if (!isDebugLoggingOn) {
        return
    }

    const logMessage = `${LOG_PREFIX} ${message}`
    switch (level) {
        case 'warn':
            console.warn(logMessage, ...data)
            break
        case 'error':
            console.error(logMessage, ...data)
            break
        default:
            console.debug(logMessage, ...data)
    }
}
