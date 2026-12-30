import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkTimeRange } from '../lib/utils/checkTimeRange.ts'

test('manual time accepts repeated and overlapping intervals', () => {
    const end = Date.now() - 1000
    const start = new Date(end - 3600000)
    assert.equal(checkTimeRange(start, new Date(end)), null)
    assert.equal(checkTimeRange(start, new Date(end)), null)
    assert.equal(checkTimeRange(new Date(end - 1800000), new Date(end)), null)
    assert.ok(checkTimeRange(start, start))
    assert.ok(checkTimeRange(start, new Date(end + 3600000)))
})
