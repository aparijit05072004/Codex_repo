'use strict';

// Authored shopkeeper questions and a fictional ledger. These records never enter the app.
const date = '2026-12-06';
const previous = '2026-12-05';
const earlier = '2026-12-04';
const ledger = {
  orders: [
    {id: 41, date, customer: 'Walk-in', status: 'completed', paymentMode: 'cash', subtotal: 500, discount: 0, tax: 25, total: 525},
    {id: 42, date, customer: 'Noor', status: 'completed', paymentMode: 'upi', subtotal: 250, discount: 0, tax: 30, total: 280},
    {id: 43, date: previous, customer: 'Mira', status: 'completed', paymentMode: 'khata', subtotal: 1000, discount: 0, tax: 50, total: 1050, paidPaise: 40000},
    {id: 44, date: earlier, customer: 'Mira', status: 'completed', paymentMode: 'khata', subtotal: 200, discount: 0, tax: 10, total: 210},
    {id: 45, date, customer: 'Walk-in', status: 'cancelled', paymentMode: 'cash', subtotal: 300, discount: 0, tax: 15, total: 315}
  ],
  settlements: [{date, customerName: 'Mira', orderId: 43, amount: 400, mode: 'upi'}],
  expenses: [
    {date, category: 'Supplies', description: 'Paper bags', amountPaise: 8325},
    {date: previous, category: 'Rent', description: 'December rent', amountPaise: 90000}
  ],
  customers: [{id: 1, name: 'Mira', openingBalance: 0, totalBilled: 1260, totalSettled: 400}],
  products: []
};

// Independently specified expected totals and identifying evidence, in display order.
const expected = {
  sales: ['sales', {orders: 2, billed: 805, gst: 55}, [41, 42]],
  cashSales: ['sales', {orders: 1, billed: 525, gst: 25}, [41]],
  yesterdaySales: ['sales', {orders: 1, billed: 1050, gst: 50}, [43]],
  receipts: ['collections', {received: 1205, repayments: 400}, [41, 42, 43]],
  upi: ['collections', {received: 680, repayments: 400}, [42, 43]],
  dues: ['unpaid', {openInvoices: 1, knownDue: 650, historicalUnknown: 1}, [43, 44]],
  debtors: ['debtors', {accounts: 1, receivable: 860}, ['Mira']],
  spend: ['expenses', {entries: 1, spent: 83.25}, ['Paper bags']],
  rent: ['expenses', {entries: 1, spent: 900}, ['December rent']],
  invoice: ['invoice', {subtotal: 1000, discount: 0, gst: 50, total: 1050}, [43],
    [{date, mode: 'upi', received: 400}]],
  clarify: null
};

const validation = [
  ['Please count my completed orders for today', 'sales'],
  ['How much did we sell on 2026-12-05?', 'yesterdaySales'],
  ['Show collections by UPI today', 'upi'],
  ['What payments came in today?', 'receipts'],
  ['Which orders are still unpaid?', 'dues'],
  ['List partially paid and outstanding invoices', 'dues'],
  ['What did the shop spend today?', 'spend'],
  ['Rent expenses this month please', 'rent'],
  ['Show customer balances please', 'debtors'],
  ['Who owes the shop money?', 'debtors'],
  ['Open invoice number 43 please', 'invoice'],
  ['Payment details for order #43', 'invoice'],
  ['Delete my cash sales', 'clarify'],
  ['What is my margin today?', 'clarify'],
  ['Open invoice #555', 'clarify'],
  ['Tell me what is new', 'clarify'],
  ['How many apples are on the shelf?', 'clarify'],
  ['Sales excluding cash', 'clarify']
];

// This split is used only after selecting the operating point on validation.
const heldout = [
  ['How many sales did we complete today?', 'sales'],
  ['What was billed in cash today?', 'cashSales'],
  ['Give me yesterday’s completed orders', 'yesterdaySales'],
  ['Aaj ki bikri kya hai?', 'sales'],
  ['How much UPI money did we collect today?', 'upi'],
  ['Total payments received for today please', 'receipts'],
  ['How much came in through UPI?', 'upi'],
  ['List the bills that are still unpaid', 'dues'],
  ['Show orders done but still not paid', 'dues'],
  ['Which customers still have a balance?', 'debtors'],
  ['Tell me my total khata outstanding', 'debtors'],
  ['How much did I spend on supplies today?', 'spend'],
  ['How much rent did we spend this month?', 'rent'],
  ['What were my outgoings today?', 'spend'],
  ['Get the details for invoice #43', 'invoice'],
  ['Show me payment details for invoice number 43', 'invoice'],
  ['Please cancel order #43', 'clarify'],
  ['How much profit did we make yesterday?', 'clarify'],
  ['Show the invoice for order #987', 'clarify'],
  ['How much did we sell between two dates?', 'clarify'],
  ['Who is the fastest supplier?', 'clarify'],
  ['Expenses on 2026-02-30 please', 'clarify']
];

module.exports = {date, ledger, expected, validation, heldout};
