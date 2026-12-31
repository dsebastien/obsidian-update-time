/**
 * A small vault for specs that run the real path of a change: the `modify`
 * event, the per-file debounce, `processFile` and `processFrontMatter`.
 *
 * It follows Obsidian where the plugin depends on it:
 *
 * - every write goes through one queue, in order;
 * - a write replaces `file.stat` and fires `modify` BEFORE its promise resolves;
 * - `processFrontMatter` parses the file again each time;
 * - the metadata cache can lag behind the file.
 *
 * It differs in one point. Obsidian compares the text of the file after it
 * wrote the YAML again, so other quotes or spaces are enough for a write. This
 * vault holds values, not text: no changed value means no write.
 *
 * Time is virtual: `advance` runs the timers that are due, in order.
 */
import { mock } from 'bun:test'
import { App, TFile } from 'obsidian'
import type { PluginManifest } from 'obsidian'
import type { PluginSettings } from './app/types'

export type FrontMatter = Record<string, unknown>

export interface FakeNote {
    file: TFile
    frontMatter: FrontMatter
}

interface Timer {
    at: number
    run: () => void
}

/** Lets everything that waits on resolved promises run to completion. */
async function settle(): Promise<void> {
    for (let i = 0; i < 50; i += 1) {
        await Promise.resolve()
    }
}

export class FakeClock {
    private timers: Timer[] = []

    constructor(public now: number) {}

    /** Runs `run` after `delayMs`. Returns the function that cancels it. */
    after(delayMs: number, run: () => void): () => void {
        const timer = { at: this.now + delayMs, run }
        this.timers.push(timer)
        return () => {
            this.timers = this.timers.filter((other) => other !== timer)
        }
    }

    sleep(delayMs: number): Promise<void> {
        return new Promise((resolve) => {
            this.after(delayMs, resolve)
        })
    }

    async advance(durationMs: number): Promise<void> {
        const end = this.now + durationMs
        await settle()
        for (;;) {
            const next = this.timers
                .filter((timer) => timer.at <= end)
                .sort((a, b) => a.at - b.at)[0]
            if (!next) {
                break
            }
            this.timers = this.timers.filter((timer) => timer !== next)
            this.now = next.at
            next.run()
            await settle()
        }
        this.now = end
    }
}

let activeClock = new FakeClock(0)

/** Obsidian's `debounce`, on the virtual clock. */
function debounce(
    callback: (...args: unknown[]) => unknown,
    delayMs = 0,
    resetTimer = false
): ((...args: unknown[]) => void) & { cancel: () => void } {
    let cancelTimer: (() => void) | undefined
    let latestArgs: unknown[] = []
    const cancel = (): void => {
        cancelTimer?.()
        cancelTimer = undefined
    }
    const debounced = (...args: unknown[]): void => {
        latestArgs = args
        if (cancelTimer && !resetTimer) {
            return
        }
        cancel()
        cancelTimer = activeClock.after(delayMs, () => {
            cancelTimer = undefined
            callback(...latestArgs)
        })
    }
    return Object.assign(debounced, { cancel })
}

const obsidian = await import('obsidian')
void mock.module('obsidian', () => ({ ...obsidian, debounce }))
// The real one reads a global from the window, and specs have no window.
void mock.module('./app/utils/is-excalidraw-file.fn', () => ({ isExcalidrawFile: () => false }))

const { UpdateTimePlugin } = await import('./app/plugin')

export class FakeVault {
    readonly clock: FakeClock
    readonly plugin: InstanceType<typeof UpdateTimePlugin>

    /** How long the metadata cache takes to follow a write. */
    cacheLagMs = 0
    /** How long a write takes. */
    writeMs = 1
    /** Errors for the next front-matter writes, one for each write. */
    readonly failures: unknown[] = []
    /** Errors for the next reads of a file, one for each read. */
    readonly readFailures: Error[] = []
    /** How often the plugin changed a file. */
    pluginWrites = 0
    /** How often the plugin opened a file to change it. */
    frontMatterOpens = 0
    /** What a read of any file returns. */
    text = 'text'

    private readonly notes = new Map<string, FakeNote>()
    private readonly cache = new Map<string, FrontMatter | undefined>()
    private queue: Promise<void> = Promise.resolve()
    private onModify: (file: TFile) => void = () => {}

    constructor(start: Date) {
        this.clock = new FakeClock(start.getTime())
        activeClock = this.clock

        const app = Object.assign(new App(), {
            vault: {
                on: (_name: string, callback: (file: TFile) => void): void => {
                    this.onModify = callback
                },
                read: (): Promise<string> => {
                    const failure = this.readFailures.shift()
                    return failure ? Promise.reject(failure) : Promise.resolve(this.text)
                },
                getMarkdownFiles: (): TFile[] => [...this.notes.values()].map(({ file }) => file)
            },
            metadataCache: {
                getFileCache: (file: TFile): { frontmatter: FrontMatter | undefined } => ({
                    frontmatter: this.cache.get(file.path)
                })
            },
            fileManager: {
                processFrontMatter: (
                    file: TFile,
                    change: (frontMatter: FrontMatter) => void
                ): Promise<void> => this.processFrontMatter(file, change)
            }
        })
        this.plugin = new UpdateTimePlugin(app, {} as PluginManifest)
        Object.assign(this.plugin, {
            app,
            registerEvent: (): void => {},
            saveData: (): Promise<void> => Promise.resolve()
        })
    }

    /** Loads the settings and subscribes to `modify`, as `onload` does. */
    async start(settings: Partial<PluginSettings> = {}): Promise<void> {
        Object.assign(this.plugin, { loadData: (): Promise<unknown> => Promise.resolve(settings) })
        await this.plugin.loadSettings()
        await settle()
        this.plugin.setupEventHandlers()
    }

    addNote(path: string, frontMatter: FrontMatter): FakeNote {
        const name = path.split('/').pop() ?? path
        const file = Object.assign(new TFile(), {
            path,
            name,
            extension: name.split('.').pop() ?? '',
            stat: { ctime: this.clock.now, mtime: this.clock.now, size: 1 }
        })
        const note = { file, frontMatter }
        this.notes.set(path, note)
        this.refreshCache(note)
        return note
    }

    /** The user, or another program, saves the note. */
    edit(note: FakeNote, change: (frontMatter: FrontMatter) => void = () => {}): void {
        void this.enqueue(async () => {
            change(note.frontMatter)
            await this.write(note)
        })
    }

    /** What the parser returns for the file, new objects each time. */
    protected load(note: FakeNote): FrontMatter {
        return structuredClone(note.frontMatter)
    }

    protected store(note: FakeNote, frontMatter: FrontMatter): void {
        note.frontMatter = structuredClone(frontMatter)
    }

    private processFrontMatter(
        file: TFile,
        change: (frontMatter: FrontMatter) => void
    ): Promise<void> {
        this.frontMatterOpens += 1
        return this.enqueue(async () => {
            const note = this.notes.get(file.path)
            if (!note) {
                throw new Error(`No such file: ${file.path}`)
            }
            const frontMatter = this.load(note)
            const before = JSON.stringify(frontMatter)
            change(frontMatter)
            if (JSON.stringify(frontMatter) === before) {
                return
            }
            if (this.failures.length > 0) {
                throw this.failures.shift()
            }
            this.store(note, frontMatter)
            this.pluginWrites += 1
            await this.write(note)
        })
    }

    private async write(note: FakeNote): Promise<void> {
        await this.clock.sleep(this.writeMs)
        note.file.stat = { ...note.file.stat, mtime: this.clock.now }
        if (this.cacheLagMs > 0) {
            this.clock.after(this.cacheLagMs, () => this.refreshCache(note))
        } else {
            this.refreshCache(note)
        }
        this.onModify(note.file)
    }

    private refreshCache(note: FakeNote): void {
        try {
            this.cache.set(note.file.path, this.load(note))
        } catch {
            // Obsidian has no front matter in its cache for a file it cannot parse.
            this.cache.set(note.file.path, undefined)
        }
    }

    private enqueue(work: () => Promise<void>): Promise<void> {
        const result = this.queue.then(work)
        this.queue = result.catch(() => {})
        return result
    }
}
