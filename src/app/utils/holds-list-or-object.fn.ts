/**
 * The whole text is one date: a year first (`2024-07-16T13:59`, `2024`), or last
 * in numbers (`07/16/2024`), with or without a time and a time zone.
 */
const DATE_TEXT =
    /^(?:\d{4}(?:[/-]\d{1,2}){0,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})(?:[T ,]+\d{1,2}(?::\d{2}){1,2}(?:\.\d+)?(?: ?[AP]M)?(?: ?(?:Z|UTC|GMT)?(?:[+-]\d{1,2}:?\d{0,2})?)?)?$/i

const isEmptyItem = (item: unknown): boolean => item === undefined || item === null || item === ''

/**
 * Whether the text is one date and nothing else. `new Date` alone would say so
 * for `note 12`, for `1,2` and for `2024-07-16 (draft)` too.
 */
const isDate = (text: string): boolean => DATE_TEXT.test(text) && !isNaN(new Date(text).getTime())

/**
 * Whether a front-matter value is a list with values or an object with keys.
 *
 * Such a value can be a history of dates or the data of another plugin, and
 * nobody can get it back once it is replaced. A list or an object that holds
 * nothing (`[]`, `[null]`, `{}`) does not count, and a list with one date
 * counts as that date.
 */
export const holdsListOrObject = (value: unknown): boolean => {
    if (typeof value !== 'object' || value === null) {
        return false
    }
    if (!Array.isArray(value)) {
        return Object.keys(value).length > 0
    }

    const items = value.filter((item) => !isEmptyItem(item))
    // `join` also opens a list in the list: `[[2024-07-16]]` without quotes
    return items.length > 1 || (items.length === 1 && !isDate(items.join()))
}
