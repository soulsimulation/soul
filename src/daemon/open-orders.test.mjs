// The end of a standing order, joined to the order it names, whichever of the two comes first.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ORDER, ORDER_ENDED } from '../together/follow.mjs';
import { ORDER_LASTS_MS, openOrders, ordersKept } from './open-orders.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`, end = (n, why = 'souls:order-displaced') => ({ name: ORDER_ENDED, fields: { 1: id(n), 2: why } });
const orders = () => { const over = [], o = openOrders((s) => over.push(s)); return { ...o, over }; };

test('an order the world ended is over: its own, once, and not the one sent after it', () => {
  const o = orders();
  o.accepted(6, id(101));
  o.accepted(11, id(109));
  o.heard([{ name: ORDER, fields: { 1: id(101), 2: 'souls:follow', 3: 'b_bo' } }]);
  assert.deepEqual(o.over, [], 'its beginning is no end');
  o.heard([end(101), end(101)]);
  assert.deepEqual(o.over, [6]);
  o.heard([end(109, 'souls:order-cancelled')]);
  assert.deepEqual(o.over, [6, 11]);
});

test('an end heard before the receipt of its order ends it at the receipt', () => {
  const o = orders();
  o.heard([end(101)]);
  assert.deepEqual(o.over, []);
  o.accepted(6, id(101));
  o.accepted(9, id(102));
  assert.deepEqual(o.over, [6]);
});

test('another Soul\'s order, an entry with no order named and a receipt without one end nothing', () => {
  const o = orders();
  o.accepted(6, null);
  o.accepted(7, id(111));
  o.heard([end(222), { name: ORDER_ENDED }, { name: ORDER_ENDED, fields: { 1: 101 } }, { name: 'souls:said', fields: { 1: id(111) } }]);
  assert.deepEqual(o.over, []);
});

test('a stopped order is over at the stop\'s answer; the end the world writes after it ends no other', () => {
  const o = orders();
  o.accepted(6, id(101));
  o.closed(6);
  o.accepted(11, id(109));
  o.heard([end(101, 'souls:order-cancelled')]);
  assert.deepEqual(o.over, [6]);
});

test('ends without a receipt are kept in a bounded number, the newest', () => {
  const o = orders();
  for (let n = 0; n < 300; n++) o.heard([end(n)]);
  o.accepted(1, id(0));
  o.accepted(2, id(299));
  assert.deepEqual(o.over, [2]);
});

test('a follow ended by a sit: while it sits only the sit goes on, and once it sits nothing does', () => {
  const going = [4, 8], o = openOrders((s) => { const k = going.indexOf(s); if (k >= 0) going.splice(k, 1); });
  o.accepted(4, id(101));
  o.heard([{ name: 'souls:sat', fields: { 1: 'b_ada' } }]);
  assert.deepEqual(going, [4, 8]);
  o.heard([end(101)]); // the sit took the body from the follow
  assert.deepEqual(going, [8]);
  going.splice(going.indexOf(8), 1); // the sit's own receipt: done
  assert.equal(going.at(-1), undefined, 'nothing for `look` to say, for `stop` to end or for a say to wait for');
});

test('the orders open are kept at each change, and the next process ends the same ones', () => {
  let kept = [];
  const keep = (orders) => { kept = JSON.parse(JSON.stringify(orders)); }, first = openOrders(() => {}, { keep });
  first.accepted(6, id(101), { verb: 'souls:follow', target: 'b_bo' }, 1000);
  first.accepted(9, id(102), { verb: 'souls:hold', number: 12 }, 2000);
  assert.deepEqual(kept, [{ intent: id(101), sequence: 6, verb: 'souls:follow', target: 'b_bo', until: 1000 + ORDER_LASTS_MS },
    { intent: id(102), sequence: 9, verb: 'souls:hold', number: 12, until: 2000 + ORDER_LASTS_MS }]);
  const over = [], next = openOrders((s) => over.push(s), { kept: ordersKept(kept, 3000), keep });
  assert.deepEqual([6, 9, 7].map(next.has), [true, true, false]);
  next.heard([end(101)]);
  next.closed(9); // stopped, or the world said none such is open
  assert.deepEqual([over, kept, next.has(6), next.has(9)], [[6, 9], [], false, false]);
});

test('an order whose end nobody heard is over after the world\'s longest order, in this process and in the next', () => {
  const over = [], o = openOrders((s) => over.push(s));
  o.accepted(6, id(101), { verb: 'souls:follow' }, 0);
  o.lapse(ORDER_LASTS_MS - 1);
  assert.deepEqual([over, o.has(6)], [[], true]);
  o.lapse(ORDER_LASTS_MS);
  assert.deepEqual([over, o.has(6)], [[6], false]);
  const was = { intent: id(1), sequence: 3, verb: 'souls:follow', until: 5000 };
  assert.deepEqual(ordersKept([was], 4999), [was]);
  assert.deepEqual(ordersKept([was], 5000), []);
  for (const odd of [undefined, null, {}, [null], [{ ...was, sequence: '3' }], [{ ...was, intent: 1 }], [{ ...was, until: 9e15 }]]) assert.deepEqual(ordersKept(odd, 0), []);
});
