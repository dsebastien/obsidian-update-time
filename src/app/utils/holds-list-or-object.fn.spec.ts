import { describe, expect, test } from 'bun:test'
import { holdsListOrObject } from './holds-list-or-object.fn'

describe('holdsListOrObject', () => {
    test.each([
        ['a list of dates', ['2023-01-01', '2024-07-16']],
        ['a list of texts', ['meeting', 'project']],
        ['a list with one text', ['draft']],
        // JavaScript takes each of these for a date
        ['a list of two numbers', [1, 2]],
        ['a list with one number', [5]],
        ['a list with a text that ends in a number', ['note 12']],
        ['a list with a text and a year', ['project 2024']],
        ['a list with a text that starts with a year', ['2024 goals']],
        ['a date with a remark', ['2024-07-16 (first version)']],
        ['a date and a time with a remark', ['2024-07-16 10:00 (call with Ann)']],
        ['a year with a remark', ['2024 (plan)']],
        ['a text that starts with a year and holds a month', ['2024 Marathon']],
        ['a date with the year last and a remark', ['07/16/2024 (moved)']],
        ['a list of numbers in the list', [[2024, 7, 16]]],
        ['a date and a year', ['Jan 1', 2024]],
        ['an object', { first: '2023-01-01' }],
        ['an object with a key and no value', { first: null }],
        ['a list of objects', [{ date: '2023-01-01' }]]
    ])('is true for %s', (_name, value) => {
        expect(holdsListOrObject(value)).toBe(true)
    })

    test.each([
        ['an empty list', []],
        ['a list of empty items', [null, '']],
        ['a list with one date', ['2024-07-16T13:59']],
        ['a list with one date and an empty item', [null, '2024-07-16']],
        ['a list with one date in another format', ['07/16/2024']],
        ['a list with one year', [2024]],
        ['a list with one month', ['2024-07']],
        ['a list with one date and a time zone', ['2024-07-16T13:59:00.123+02:00']],
        ['a list with one date in UTC', ['2024-07-16T13:59:00Z']],
        ['a list with one date and a time in 12 hours', ['7/16/2024, 1:59 PM']],
        ['a link in brackets, which YAML reads as a list', [['2024-07-16']]],
        ['an empty object', {}],
        ['nothing', undefined],
        ['null', null],
        ['a text', '2024-07-16'],
        ['a number', 2024]
    ])('is false for %s', (_name, value) => {
        expect(holdsListOrObject(value)).toBe(false)
    })
})
