const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'app.js'), 'utf8');
function section(start, end) {
  const first = source.indexOf(start), last = source.indexOf(end, first);
  assert.ok(first >= 0 && last > first, `Missing score calculation section: ${start}`);
  return source.slice(first, last);
}
function scorebook(options = {}) {
  const context = vm.createContext({ options });
  vm.runInContext([
    section('const UMA=', 'const UMA_LBL='),
    section('function defaults(', 'function sample('),
    'const S={rules:Object.assign(defaults(options.players || 4),options)};',
    'const N=()=>S.rules.players;',
    section('const umaArr=', 'const fmtPt='),
    'globalThis.book={toPt,calc};'
  ].join('\n'), context);
  return context.book;
}
function scores(points, options = {}, extra = {}) {
  const game = { pts: points, seat: points.map((_, i) => i), ...extra };
  return Array.from(scorebook(options).calc(game).score);
}

test('500-point remainders below the return score round down', () => {
  const book = scorebook();
  for (const [points, expected] of [[500,-30],[10500,-20],[20500,-10],[28500,-2],[29500,-1]]) {
    assert.equal(book.toPt(points), expected, `${points} points`);
  }
});

test('500 and 600 points form the rounding boundary on both sides of the return score', () => {
  const book = scorebook();
  for (const [points, expected] of [[29400,-1],[29500,-1],[29600,0],[30000,0],[30400,0],[30500,0],[30600,1]]) {
    assert.equal(book.toPt(points), expected, `${points} points`);
  }
});

test('negative holdings use the same rounding intervals', () => {
  const book = scorebook();
  for (const [points, expected] of [[-1600,-32],[-1500,-32],[-1400,-31],[-600,-31],[-500,-31],[-400,-30],[0,-30]]) {
    assert.equal(book.toPt(points), expected, `${points} points`);
  }
});

test('holdings are rounded before a custom return score is subtracted', () => {
  const book = scorebook({ ret: 30500 });
  assert.equal(book.toPt(29500), -1.5);
  assert.equal(book.toPt(29600), -0.5);
  assert.equal(book.toPt(30600), 0.5);
});

test('four-player settlement assigns rounding differences to the top player', () => {
  const actual = scores([40000,29500,20500,10000]);
  assert.deepEqual(actual, [61,9,-20,-50]);
  assert.equal(actual.reduce((a,b) => a+b, 0), 0);
});

test('three-player settlement rounds 39500 down against a 40000 return score', () => {
  const actual = scores([50000,39500,15500], { players: 3 });
  assert.deepEqual(actual, [36,-1,-35]);
  assert.equal(actual.reduce((a,b) => a+b, 0), 0);
});

test('a 500-point remainder on the top player alone does not change settlement', () => {
  assert.deepEqual(scores([40500,29900,19600,10000]), [60,10,-20,-50]);
});

test('tied top players share the total after rounding the other players', () => {
  assert.deepEqual(scores([35000,35000,19500,10500], { tie: 'split' }), [35.5,35.5,-21,-50]);
});

test('waiting members are excluded from settlement', () => {
  assert.deepEqual(scores([null,40000,29500,null,20500,10000], {}, { seat: [-1,0,1,-1,2,3] }), [null,61,9,null,-20,-50]);
});

test('other rounding modes retain their existing settlement behavior', () => {
  assert.deepEqual(scores([40000,29500,20500,10000], { round: 'shisha' }), [61,9,-20,-50]);
  assert.deepEqual(scores([40000,29500,20500,10000], { round: 'kirisute' }), [59,10,-19,-50]);
  assert.deepEqual(scores([40000,29500,20500,10000], { round: 'none' }), [60,9.5,-19.5,-50]);
});
