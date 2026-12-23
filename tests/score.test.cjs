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

test('返し点未満の持ち点でも末尾500点は切り捨てる', () => {
  const book = scorebook();
  for (const [points, expected] of [[500,-30],[10500,-20],[20500,-10],[28500,-2],[29500,-1]]) {
    assert.equal(book.toPt(points), expected, `${points} points`);
  }
});

test('返し点の上下とも500点以下は切り捨て、600点以上は切り上げる', () => {
  const book = scorebook();
  for (const [points, expected] of [[29400,-1],[29500,-1],[29600,0],[30000,0],[30400,0],[30500,0],[30600,1]]) {
    assert.equal(book.toPt(points), expected, `${points} points`);
  }
});

test('持ち点がマイナスでも同じ境界で五捨六入する', () => {
  const book = scorebook();
  for (const [points, expected] of [[-1600,-32],[-1500,-32],[-1400,-31],[-600,-31],[-500,-31],[-400,-30],[0,-30]]) {
    assert.equal(book.toPt(points), expected, `${points} points`);
  }
});

test('返し点に端数があっても持ち点を五捨六入してから差し引く', () => {
  const book = scorebook({ ret: 30500 });
  assert.equal(book.toPt(29500), -1.5);
  assert.equal(book.toPt(29600), -0.5);
  assert.equal(book.toPt(30600), 0.5);
});

test('四麻では他家を五捨六入した端数をトップで調整する', () => {
  const actual = scores([40000,29500,20500,10000]);
  assert.deepEqual(actual, [61,9,-20,-50]);
  assert.equal(actual.reduce((a,b) => a+b, 0), 0);
});

test('三麻の40,000点返しでは39,500点を39,000点として計算する', () => {
  const actual = scores([50000,39500,15500], { players: 3 });
  assert.deepEqual(actual, [36,-1,-35]);
  assert.equal(actual.reduce((a,b) => a+b, 0), 0);
});

test('トップだけに末尾500点があっても他家の合計から精算する', () => {
  assert.deepEqual(scores([40500,29900,19600,10000]), [60,10,-20,-50]);
});

test('トップ同点の分け合いでは他家を五捨六入した後の合計を等分する', () => {
  assert.deepEqual(scores([35000,35000,19500,10500], { tie: 'split' }), [35.5,35.5,-21,-50]);
});

test('待機中のメンバーは精算に含めない', () => {
  assert.deepEqual(scores([null,40000,29500,null,20500,10000], {}, { seat: [-1,0,1,-1,2,3] }), [null,61,9,null,-20,-50]);
});

test('五捨六入以外の端数処理は従来どおり精算する', () => {
  assert.deepEqual(scores([40000,29500,20500,10000], { round: 'shisha' }), [61,9,-20,-50]);
  assert.deepEqual(scores([40000,29500,20500,10000], { round: 'kirisute' }), [59,10,-19,-50]);
  assert.deepEqual(scores([40000,29500,20500,10000], { round: 'none' }), [60,9.5,-19.5,-50]);
});
