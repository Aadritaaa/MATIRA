const test = require('node:test');
const assert = require('node:assert');
const { assessPrice, convertPrice, calculateVariance } = require('./backend/services/aiAssessmentService');

const potato = { wholesale_min_price: 30, wholesale_max_price: 38, wholesale_avg_price: 34, unit: 'kg' };

test('variance is 0 at the market average', () => {
  assert.strictEqual(calculateVariance(34, 34), 0);
});

test('fair price within 10%', () => {
  assert.strictEqual(assessPrice(34, potato).deal_rating, 'Fair Market Value');
  assert.strictEqual(assessPrice(33, potato).deal_rating, 'Fair Market Value');
});

test('favorable to buyer below -10% but inside range', () => {
  const r = assessPrice(30, potato);
  assert.strictEqual(r.deal_rating, 'Favorable to Buyer');
  assert.strictEqual(r.variance_percentage, -11.76);
});

test('favorable to seller above +10% but inside range', () => {
  const r = assessPrice(38, potato);
  assert.strictEqual(r.deal_rating, 'Favorable to Seller');
  assert.strictEqual(r.variance_percentage, 11.76);
});

test('out of range is checked before the 10% bands', () => {
  assert.strictEqual(assessPrice(60, potato).deal_rating, 'Out of Normal Range');
  assert.strictEqual(assessPrice(20, potato).deal_rating, 'Out of Normal Range');
});

test('rejects invalid prices', () => {
  assert.throws(() => assessPrice(0, potato), /positive number/);
  assert.throws(() => assessPrice('abc', potato), /positive number/);
  assert.throws(() => assessPrice(-5, potato), /positive number/);
});

test('unit conversion', () => {
  assert.strictEqual(convertPrice(0.035, 'g', 'kg'), 35);
  assert.strictEqual(convertPrice(3500, 'quintal', 'kg'), 35);
  assert.strictEqual(convertPrice(12, 'piece', 'dozen'), 144);
  assert.strictEqual(convertPrice(35, 'kg', 'liter'), null);
  assert.strictEqual(convertPrice(35, 'bogus', 'kg'), null);
});