/**
 * @fileoverview Tests for the multi-select card filter behind the card
 * dropdown (Offers / Added / Benefits): the filter value helpers and the
 * dropdown's option model. Pure functions only — no DOM.
 */

import assert from 'node:assert/strict';
import {test} from 'node:test';

import api from '../src/amex-assistant.user.js';

const {
  cardFilterTokens,
  cardFilterHas,
  normalizeCardFilter,
  toggleCardFilter,
  cardOptionParts,
  canFilterMulti,
  buildCardOptions,
  addableCards,
  pruneSelectedToFilter,
} = api;

const TOKENS = ['PLAT', 'GOLD', 'SUPP'];

/**
 * A minimal snapshot card.
 * @param {string} token Card token.
 * @param {string} family Product family.
 * @param {string} digits Display digits.
 * @param {!Object=} extra Overrides (relationship, readFailed, …).
 * @return {!Object} Card.
 */
function card(token, family, digits, extra = {}) {
  return {token, family, digits, name: `${family} ••${digits}`,
    relationship: 'BASIC', readFailed: false, ...extra};
}

const CARDS = [
  card('PLAT', 'Platinum', '31004'),
  card('GOLD', 'Gold', '2008'),
  card('SUPP', 'Platinum', '3011', {relationship: 'SUPP'}),
];

test('cardFilterTokens reads all / legacy token / list shapes', () => {
  assert.equal(cardFilterTokens('all'), null);
  assert.equal(cardFilterTokens(undefined), null);
  assert.equal(cardFilterTokens([]), null, 'empty list means all');
  assert.deepEqual(cardFilterTokens('PLAT'), ['PLAT'], 'legacy single token');
  assert.deepEqual(cardFilterTokens(['PLAT', 'GOLD']), ['PLAT', 'GOLD']);
});

test('cardFilterHas passes everything for all, else only selected', () => {
  assert.equal(cardFilterHas('all', 'GOLD'), true);
  assert.equal(cardFilterHas('PLAT', 'PLAT'), true);
  assert.equal(cardFilterHas('PLAT', 'GOLD'), false);
  assert.equal(cardFilterHas(['PLAT', 'GOLD'], 'GOLD'), true);
  assert.equal(cardFilterHas(['PLAT', 'GOLD'], 'SUPP'), false);
});

test('normalizeCardFilter collapses empty / complete and drops unknown', () => {
  assert.equal(normalizeCardFilter([], TOKENS), 'all');
  assert.equal(normalizeCardFilter(['SUPP', 'PLAT', 'GOLD'], TOKENS), 'all',
    'selecting every card is the same as no filter');
  assert.equal(normalizeCardFilter(['GONE'], TOKENS), 'all',
    'a token no longer on offer is dropped');
  assert.deepEqual(normalizeCardFilter(['SUPP', 'PLAT'], TOKENS),
    ['PLAT', 'SUPP'], 'kept in dropdown order');
  assert.deepEqual(normalizeCardFilter('GOLD', TOKENS), ['GOLD']);
});

test('toggleCardFilter: first tick from all selects just that card', () => {
  let cf = 'all';
  cf = toggleCardFilter(cf, 'GOLD', TOKENS);
  assert.deepEqual(cf, ['GOLD']);
  cf = toggleCardFilter(cf, 'PLAT', TOKENS);
  assert.deepEqual(cf, ['PLAT', 'GOLD']);
  cf = toggleCardFilter(cf, 'SUPP', TOKENS);
  assert.equal(cf, 'all', 'ticking the last card completes the set');
});

test('toggleCardFilter: unticking the last selected card returns all', () => {
  let cf = ['PLAT', 'GOLD'];
  cf = toggleCardFilter(cf, 'PLAT', TOKENS);
  assert.deepEqual(cf, ['GOLD']);
  cf = toggleCardFilter(cf, 'GOLD', TOKENS);
  assert.equal(cf, 'all');
});

test('buildCardOptions groups primary vs supplementary with counts', () => {
  const counts = new Map([['PLAT', 37], ['GOLD', 29]]);
  const m = buildCardOptions(CARDS, ['GOLD'], {counts, allCount: 51});
  assert.deepEqual(m.all, {selected: false, count: 51});
  assert.equal(m.selectedCount, 1);
  assert.deepEqual(m.groups.map((g) => g.kind), ['primary', 'supp']);
  const [plat, gold] = m.groups[0].options;
  assert.equal(plat.label, 'Platinum');
  assert.equal(plat.digits, '31004');
  assert.equal(plat.count, 37);
  assert.equal(plat.selected, false);
  assert.equal(gold.selected, true);
  assert.equal(m.groups[1].options[0].count, null, 'no count supplied');
});

test('buildCardOptions marks all selected when not narrowing', () => {
  const m = buildCardOptions(CARDS, 'all');
  assert.equal(m.all.selected, true);
  assert.equal(m.selectedCount, 0);
  assert.ok(m.groups.every((g) => g.options.every((o) => !o.selected)));
});

test('buildCardOptions treats a complete selection as all', () => {
  const m = buildCardOptions(CARDS, ['PLAT', 'GOLD', 'SUPP']);
  assert.equal(m.all.selected, true);
  assert.equal(m.selectedCount, 0);
});

test('buildCardOptions filters by query and drops empty groups', () => {
  const byDigits = buildCardOptions(CARDS, 'all', {query: '2008'});
  assert.deepEqual(byDigits.groups.map((g) => g.kind), ['primary']);
  assert.deepEqual(byDigits.groups[0].options.map((o) => o.token), ['GOLD']);

  const byName = buildCardOptions(CARDS, 'all', {query: '  PLATINUM '});
  assert.deepEqual(
    byName.groups.flatMap((g) => g.options.map((o) => o.token)),
    ['PLAT', 'SUPP']);

  assert.deepEqual(buildCardOptions(CARDS, 'all', {query: 'zzz'}).groups, []);
});

test('buildCardOptions flags cards whose read failed', () => {
  const cards = [...CARDS, card('BAD', 'Blue Cash', '9001',
    {readFailed: true})];
  const m = buildCardOptions(cards, 'all');
  const bad = m.groups[0].options.find((o) => o.token === 'BAD');
  assert.equal(bad.readFailed, true);
});

test('addableCards narrows to cardFilter while skipping enrolled cards', () => {
  const group = {cards: [
    {token: 'PLAT', offerId: '1', enrolled: false},
    {token: 'GOLD', offerId: '2', enrolled: true},
    {token: 'SUPP', offerId: '3', enrolled: false},
  ]};
  assert.deepEqual(addableCards(group).map((c) => c.token), ['PLAT', 'SUPP']);
  assert.deepEqual(addableCards(group, ['PLAT']).map((c) => c.token), ['PLAT']);
  assert.deepEqual(addableCards(group, ['GOLD']), [],
    'already enrolled on the filtered card');
});

test('pruneSelectedToFilter drops out-of-scope tokens and empty offers', () => {
  const sel = new Map([
    ['O1', new Set(['PLAT', 'GOLD', 'SUPP'])],
    ['O2', new Set(['SUPP'])],
  ]);
  assert.equal(pruneSelectedToFilter(sel, 'all'), 0);
  assert.equal(sel.get('O1').size, 3, 'all leaves selection untouched');

  assert.equal(pruneSelectedToFilter(sel, ['PLAT', 'GOLD']), 2);
  assert.deepEqual([...sel.get('O1')], ['PLAT', 'GOLD']);
  assert.equal(sel.has('O2'), false, 'empty offer selection is removed');
});

test('cardOptionParts falls back family -> shortName -> name -> tail', () => {
  assert.deepEqual(cardOptionParts({family: 'Platinum', digits: '31004'}, 'T1'),
    {label: 'Platinum', digits: '31004'});
  assert.deepEqual(
    cardOptionParts({family: '', shortName: 'Gold', digits: '2008'}, 'T2'),
    {label: 'Gold', digits: '2008'});
  assert.deepEqual(
    cardOptionParts({family: '', shortName: '', name: 'Amex', digits: '1009'},
      'T3'),
    {label: 'Amex', digits: '1009'});
  // When no name exists (or family already fell back to …digits), digits is ''
  // so callers never render "…9876 …9876".
  assert.deepEqual(cardOptionParts({family: '', digits: '9876'}, 'tok9876'),
    {label: '…9876', digits: ''});
  assert.deepEqual(cardOptionParts(null, 'tok4321'),
    {label: '…4321', digits: ''});
});

test('canFilterMulti disables multi-card filter on 1-card scope', () => {
  assert.equal(canFilterMulti(CARDS, 'all'), true);
  assert.equal(canFilterMulti(CARDS, ['PLAT', 'GOLD']), true);
  assert.equal(canFilterMulti(CARDS, ['PLAT']), false);
  assert.equal(canFilterMulti([CARDS[0]], 'all'), false, '1-card account');
});
