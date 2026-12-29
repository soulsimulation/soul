// The end of a standing order, joined to the order it names, whichever of the two comes first.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ORDER, ORDER_ENDED } from '../together/follow.mjs';
import { openOrders } from './open-orders.mjs';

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
