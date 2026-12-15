const assert = require('node:assert/strict');
require('./engine.js');

const helpers = globalThis.VariationEngine.__test;
const fields = { sku: 1, parentage: 4, item_name: 7, brand: 9, product_id: 11 };

const sampleRow = {
  1: 'ABC123',
  4: 'Parent',
  7: 'Adidas Blue Sneakers',
  9: 'Sony',
  11: '714532191586'
};
const parentRow = {
  1: 'JK-heating pad-Sky',
  4: 'Parent',
  7: 'Pet Heating Pad for Cats',
  9: 'Rest-Eazzzy'
};
const childRows = [
  ['JK-heating pad-sky gray-S', 'Child'],
  ['JK-heating pad-sky gray-M', 'Child'],
  ['JK-heating pad-sky gray-L', 'Child'],
  ['JK-heating pad-sky pink-S', 'Child'],
  ['JK-heating pad-sky pink-M', 'Child'],
  ['JK-heating pad-sky pink-L', 'Child']
];

const sourceRows = new Map([[6, sampleRow], [7, parentRow]]);
childRows.forEach(([sku, parentage], index) => {
  sourceRows.set(8 + index, { 1: sku, 4: parentage, 7: 'Pet Heating Pad' });
});

assert.equal(helpers.isExampleProductRow(sampleRow, fields), true);
assert.equal(helpers.isExampleProductRow(parentRow, fields), false);
assert.equal(helpers.detectDataStart(sourceRows, 5, fields), 7);
assert.deepEqual(
  helpers.productRows(sourceRows, 5, fields).map(([row]) => row),
  [7, 8, 9, 10, 11, 12, 13]
);
assert.equal(
  helpers.productRows(sourceRows, 5, fields).filter(([, row]) => row[fields.parentage] === 'Parent').length,
  1
);
assert.equal(
  helpers.productRows(sourceRows, 5, fields).filter(([, row]) => row[fields.parentage] === 'Child').length,
  6
);

// Regression: some Amazon templates use a realistic-looking SKU in row 6
// for their example parent. It is still a template example, not live data.
const realisticSampleRow = {
  1: 'JK-HEATING-PAD-SKY-PARENT',
  4: 'Parent',
  7: 'Pet Heating Pad for Cats',
  9: 'Rest-Eazzzy'
};
const actualParentRow = {
  1: 'JK-heating-pad-new-parent',
  4: 'Parent',
  7: 'Pet Heating Pad for Cats',
  9: 'Rest-Eazzzy'
};
const actualChildRow = {
  1: 'JK-heating-pad-gray-S',
  4: 'Child',
  7: 'Pet Heating Pad for Cats',
  9: 'Rest-Eazzzy'
};
const realisticSampleRows = new Map([
  [6, realisticSampleRow],
  [7, actualParentRow],
  [8, actualChildRow]
]);
assert.equal(helpers.isExampleProductRow(realisticSampleRow, fields), false);
assert.equal(helpers.detectDataStart(realisticSampleRows, 5, fields), 7);
assert.equal(helpers.isDataRow(6, 7), false);
assert.equal(helpers.isDataRow(7, 7), true);
assert.deepEqual(
  helpers.productRows(realisticSampleRows, 5, fields, 7).map(([row]) => row),
  [7, 8]
);
assert.equal(
  helpers.productRows(realisticSampleRows, 5, fields, 7).filter(([, row]) => row[fields.parentage] === 'Parent').length,
  1
);

const markerRows = new Map([
  [6, {}],
  [7, { ...sampleRow, 20: 'Prefilled Attributes' }],
  [8, parentRow],
  [9, { 1: 'Child-SKU', 4: 'Child', 7: 'Pet Heating Pad' }]
]);
assert.equal(helpers.detectDataStart(markerRows, 5, fields), 8);
assert.deepEqual(
  helpers.productRows(markerRows, 5, fields).map(([row]) => row),
  [8, 9]
);

const blankTemplateRows = new Map([[6, sampleRow]]);
assert.equal(helpers.detectDataStart(blankTemplateRows, 5, fields), 7);
assert.deepEqual(helpers.productRows(blankTemplateRows, 5, fields), []);

console.log('Variation template regression tests passed.');
