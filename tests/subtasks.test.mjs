import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { parsePastedSubtasks, serializeSubtasks, readSubtasks, setSubtaskCompletion, stripSubtaskIds } from '../lib/utils/subtasks.ts'

test('the supplied Catalan list produces 15 subtasks without losing any text', async () => {
    const text = (await readFile(new URL('./fixtures/subtareas-seo-ca.txt', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
    const items = parsePastedSubtasks(text)
    assert.equal(items.length, 15)
    assert.equal(items[0].text, 'Revisar el web i els informes de Google.')
    assert.equal(items[0].description, 'Comprovar que els canvis anteriors s’han aplicat, veure si Google ja els reflecteix i detectar si han aparegut errors nous.')
    assert.deepEqual(items.map(item => `${item.text} ${item.description}`), text.trim().split('\n'))
    const withBackslashes = text.trim().split('\n').join('\\\r\n') + '\\'
    assert.deepEqual(parsePastedSubtasks(withBackslashes), items)
})

test('bullets, numbers and checklists are accepted, and empty markers are ignored', () => {
    assert.deepEqual(parsePastedSubtasks('\n- Primer punt\n2. Segon punt. Detalls.\n• Tercer punt\n- [x] Fet\n[ ] Pendent\n-\n1.\n- [ ]\n'), [
        { text: 'Primer punt', description: '', isCompleted: false },
        { text: 'Segon punt.', description: 'Detalls.', isCompleted: false },
        { text: 'Tercer punt', description: '', isCompleted: false },
        { text: 'Fet', description: '', isCompleted: true },
        { text: 'Pendent', description: '', isCompleted: false }
    ])
    assert.deepEqual(parsePastedSubtasks('  \n \\ \n'), [])
    assert.equal(parsePastedSubtasks('Revisar /ca/projectes i C:\\projectes')[0].text, 'Revisar /ca/projectes i C:\\projectes')
})

test('existing checklist subtasks and completion states survive editing', () => {
    const legacy = 'Descripció de la tasca\n\n---SUBTASKS---\n- [x] Fet\n- [ ] Pendent'
    const parsed = readSubtasks(legacy)
    assert.equal(parsed.description, 'Descripció de la tasca')
    assert.equal(parsed.subtasks[0].isCompleted, true)
    assert.equal(parsed.subtasks[1].isCompleted, false)
    assert.deepEqual(readSubtasks(serializeSubtasks(parsed.description, parsed.subtasks)), parsed)
    assert.equal(stripSubtaskIds(serializeSubtasks(parsed.description, parsed.subtasks)), legacy)
    assert.equal(readSubtasks(legacy.replace(/\n/g, '\r\n')).subtasks.length, 2)
    assert.deepEqual(readSubtasks('Text sense subtasques'), { description: 'Text sense subtasques', subtasks: [] })
})

test('legacy IDs follow subtasks through renaming, reordering and completion changes', () => {
    const { description, subtasks } = readSubtasks('Notes\n\n---SUBTASKS---\n- [ ] Primer\n- [ ] Segon')
    const [first, second] = subtasks
    const saved = serializeSubtasks(description, [{ ...second, text: 'Renamed' }, first])
    assert.deepEqual(readSubtasks(saved).subtasks.map(item => [item.id, item.text]), [
        ['saved-1', 'Renamed'],
        ['saved-0', 'Primer'],
    ])
    const marked = setSubtaskCompletion(saved.replaceAll('\n', '\r\n'), 'saved-0', true)
    assert.deepEqual(readSubtasks(marked).subtasks.map(item => item.isCompleted), [false, true])
})

test('imported details and manual edits persist through save and reopen', async () => {
    const text = await readFile(new URL('./fixtures/subtareas-seo-ca.txt', import.meta.url), 'utf8')
    const imported = parsePastedSubtasks(text).map((item, index) => ({ ...item, id: `import-${index}` }))
    imported[0].description += '\nMés informació.\n\n- [ ] Aquesta línia és part dels detalls.'
    imported[0].isCompleted = true
    const existing = { id: 'existing', text: 'Subtasca existent', description: '', isCompleted: true }
    const all = [existing, ...imported]
    const saved = serializeSubtasks('Descripció original', all)
    const parsed = readSubtasks(saved)
    assert.equal(parsed.description, 'Descripció original')
    assert.deepEqual(parsed.subtasks.map(({ id, ...item }) => item), all.map(({ id, ...item }) => item))
    assert.equal(serializeSubtasks(parsed.description, parsed.subtasks), saved)
    assert.equal(serializeSubtasks('Original', [{ id: 'blank', text: ' ', isCompleted: false }]), 'Original')
})

test('marking subtasks changes only the selected entry and accepts legacy lists', () => {
    const saved = 'Tasca\r\n\r\n---SUBTASKS---\r\n- [ ] Primer\r\n  - [ ] Apunt\r\n\r\nSegon\r\n- [X] Tercer'
    const selected = setSubtaskCompletion(saved, 'saved-1', true)
    assert.equal(selected, saved.replace('\r\nSegon', '\r\n- [x] Segon'))
    assert.deepEqual(readSubtasks(selected).subtasks.map(item => item.isCompleted), [false, true, true])
    assert.equal(setSubtaskCompletion(selected, 'saved-2', false), selected.replace('[X] Tercer', '[ ] Tercer'))
    assert.equal(setSubtaskCompletion(saved, 'saved-0', false), saved)
    assert.equal(setSubtaskCompletion(saved, 'saved-3', true), null)
    assert.equal(setSubtaskCompletion('Notes\r\n---SUBTASKS---\r\n- [ ] Example', 'saved-0', true), null)
})
