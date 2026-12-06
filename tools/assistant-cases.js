'use strict';
// End-to-end assistant cases: a small fictional ledger, expected figures
// worked out by hand, and shopkeeper questions written after the intent model
// was frozen. These records never enter the app or the training data.
const date = '2026-12-06'; // a Sunday
const previous = '2026-12-05';
const earlier = '2026-12-04';
const ledger = {
  products: [
    {id: 1, name: 'Sona Masoori Rice 10kg', sku: 'RICE-10', price: 620, cost: 540, stock: 3, reorderLevel: 5},
    {id: 2, name: 'Mustard Oil 1L', sku: 'OIL-1', price: 180, cost: 150, stock: 40, reorderLevel: 10},
    {id: 3, name: 'Darjeeling Tea 250g', sku: 'TEA-250', price: 140, cost: 100, stock: 0, reorderLevel: 5}
  ],
  customers: [
    {id: 1, name: 'Mira', openingBalance: 0, totalBilled: 1260, totalSettled: 400},
    {id: 2, name: 'Noor', openingBalance: 0, totalBilled: 0, totalSettled: 0}
  ],
  orders: [
    {id: 41, date, customer: 'Walk-in', status: 'completed', paymentMode: 'cash', subtotal: 500, discount: 0, tax: 25, total: 525,
      items: [{id: 2, name: 'Mustard Oil 1L', price: 250, qty: 2, cost: 150}]},
    {id: 42, date, customer: 'Noor', customerId: 2, status: 'completed', paymentMode: 'upi', subtotal: 250, discount: 0, tax: 30, total: 280,
      items: [{id: 3, name: 'Darjeeling Tea 250g', price: 125, qty: 2, cost: 100}]},
    {id: 43, date: previous, customer: 'Mira', customerId: 1, status: 'completed', paymentMode: 'khata', subtotal: 1000, discount: 0, tax: 50, total: 1050, paidPaise: 40000,
      items: [{id: 1, name: 'Sona Masoori Rice 10kg', price: 500, qty: 2, cost: 440}]},
    {id: 44, date: earlier, customer: 'Mira', customerId: 1, status: 'completed', paymentMode: 'khata', subtotal: 200, discount: 0, tax: 10, total: 210,
      items: [{id: 2, name: 'Mustard Oil 1L', price: 200, qty: 1}]},
    {id: 45, date, customer: 'Walk-in', status: 'cancelled', paymentMode: 'cash', subtotal: 300, discount: 0, tax: 15, total: 315,
      items: [{id: 2, name: 'Mustard Oil 1L', price: 300, qty: 1, cost: 150}]}
  ],
  settlements: [{date, customerName: 'Mira', customerId: 1, orderId: 43, amount: 400, mode: 'upi'}],
  expenses: [
    {date, category: 'Supplies', description: 'Paper bags', amountPaise: 8325},
    {date: previous, category: 'Rent', description: 'December rent', amountPaise: 90000}
  ],
  purchases: [{id: 1, date: '2026-12-02', supplier: 'Lakshmi Traders', mode: 'bank',
    items: [{productId: 1, name: 'Sona Masoori Rice 10kg', qty: 5, unitCost: 440, taxable: 2200, gst: 110}], taxable: 2200, gst: 110, total: 2310}]
};

// [intent, summary, evidence in display order]. Evidence is invoice numbers,
// descriptions, customers, products or references, whichever the rows carry.
const expected = {
  salesToday: ['sales', {orders: 2, billed: 805, gst: 55}, [41, 42]],
  cashSales: ['sales', {orders: 1, billed: 525, gst: 25}, [41]],
  yesterdaySales: ['sales', {orders: 1, billed: 1050, gst: 50}, [43]],
  teaSales: ['sales', {orders: 1, units: 2, revenue: 250}, [42]],
  receipts: ['collections', {received: 1205, repayments: 400}, [41, 42, 43]],
  upi: ['collections', {received: 680, repayments: 400}, [42, 43]],
  miraPaid: ['collections', {received: 400, repayments: 400}, [43]],
  dues: ['unpaid', {openInvoices: 1, knownDue: 650, historicalUnknown: 1}, [43, 44]],
  debtors: ['debtors', {accounts: 1, receivable: 860}, ['Mira']],
  spendToday: ['expenses', {entries: 1, spent: 83.25}, ['Paper bags']],
  rent: ['expenses', {entries: 1, spent: 900}, ['December rent']],
  spendMonth: ['expenses', {entries: 2, spent: 983.25}, ['Paper bags', 'December rent']],
  purchasesMonth: ['purchases', {bills: 1, taxable: 2200, gst: 110, total: 2310}, ['PUR-1']],
  cashToday: ['cashflow', {moneyIn: 1205, moneyOut: 83.25, net: 1121.75}, ['INV-41', 'INV-42', 'INV-43', 'Paper bags']],
  profitToday: ['profit', {netSales: 750, costOfGoods: 500, grossProfit: 250, expenses: 83.25, netProfit: 166.75}, ['Mustard Oil 1L', 'Darjeeling Tea 250g']],
  profitMonth: ['profit', {netSales: 1950, costOfGoods: 1380, grossProfit: 370, expenses: 983.25, netProfit: -613.25},
    ['Sona Masoori Rice 10kg', 'Mustard Oil 1L', 'Darjeeling Tea 250g']],
  gstMonth: ['gst', {outputGst: 115, inputGst: 110, gstPayable: 5}, ['GST charged on sales', 'GST paid on supplier bills', 'Estimated GST to pay']],
  topMonth: ['top_products', {productsSold: 3, revenue: 1950}, ['Sona Masoori Rice 10kg', 'Mustard Oil 1L', 'Darjeeling Tea 250g']],
  lowStock: ['stock', {lowItems: 2, valueAtCost: 7620, valueAtPrice: 9060}, ['Darjeeling Tea 250g', 'Sona Masoori Rice 10kg']],
  riceStock: ['stock', {lowItems: 2, valueAtCost: 7620, valueAtPrice: 9060}, ['Sona Masoori Rice 10kg']],
  invoice: ['invoice', {subtotal: 1000, discount: 0, gst: 50, total: 1050}, [43], [{date, mode: 'upi', received: 400}]],
  overviewToday: ['overview', {orders: 2, billed: 805, collected: 1205, moneyOut: 83.25, netCash: 1121.75, netProfit: 166.75, receivable: 860},
    ['Mustard Oil 1L', 'Darjeeling Tea 250g']],
  gstCalc: ['calculate', {result: 2832}, ['Amount before GST', 'GST at 18%', 'Total with GST']],
  marginCalc: ['calculate', {result: 20}, ['Cost price', 'Selling price', 'Profit per unit', 'Margin on selling price (%)', 'Markup on cost (%)']],
  decline: null // the assistant should ask, refuse or explain instead of giving figures
};

const cases = [
  ['How many bills did we cut today?', 'salesToday'],
  ['aaj kitne order complete hue', 'salesToday'],
  ['What did we bill in cash today?', 'cashSales'],
  ['Sales on 2026-12-05', 'yesterdaySales'],
  ['gotokal er bikri koto', 'yesterdaySales'],
  ['How much tea did we sell today?', 'teaSales'],
  ['How much money came in today?', 'receipts'],
  ['ajke koto taka pelam', 'receipts'],
  ['UPI receipts today', 'upi'],
  ['How much did Mira pay today?', 'miraPaid'],
  ['Which credit bills are still open?', 'dues'],
  ['kaun kaun se bill ka paisa baaki hai', 'dues'],
  ['Who owes the shop money?', 'debtors'],
  ['khata balance of all customers', 'debtors'],
  ['How much did I spend today?', 'spendToday'],
  ['Rent paid this month', 'rent'],
  ['is mahine dukaan ka kharcha kitna hua', 'spendMonth'],
  ['How much stock did I buy this month?', 'purchasesMonth'],
  ['ei mashe supplier ke koto dilam', 'purchasesMonth'],
  ['Money in and money out today', 'cashToday'],
  ['Did I make a profit today?', 'profitToday'],
  ['is mahine kitna munafa hua', 'profitMonth'],
  ['How much GST do I owe this month?', 'gstMonth'],
  ['Top selling items this month', 'topMonth'],
  ['What do I need to restock?', 'lowStock'],
  ['How much rice is left?', 'riceStock'],
  ['Show me bill #43', 'invoice'],
  ['43 number invoice dikhao', 'invoice'],
  ['How did the shop do today?', 'overviewToday'],
  ['18% GST on 2400', 'gstCalc'],
  ['Bought at 80, selling at 100. What is my margin?', 'marginCalc'],
  ['Please cancel order #43', 'decline'],
  ['Show the invoice for order #987', 'decline'],
  ['Expenses on 2026-02-30 please', 'decline'],
  ['Sales tomorrow', 'decline'],
  ['Who is the fastest supplier in town?', 'decline'],
  ['Tell me a joke', 'decline'],
  ['Change the price of rice to 700', 'decline']
];

module.exports = {date, ledger, expected, cases};
