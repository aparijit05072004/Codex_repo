'use strict';
// Generates labelled shopkeeper questions for training the intent model.
// Template syntax: (a|b) picks one, [x] is optional, {slot} is filled per
// language. Output is deterministic for a given seed. Shop-specific names are
// written as the masks the app uses at run time (xproduct, xcustomer, xnum),
// with some everyday product words left unmasked for robustness.

const PERIODS = {
  en: ['today', 'today', 'yesterday', 'this week', 'last week', 'this month', 'last month', 'this year', 'last 7 days',
    'last 30 days', 'on 5 dec', 'in november', 'on monday', 'so far', 'all time', 'for 2026-11-20', 'since last week', '', '', ''],
  hi: ['aaj', 'aaj', 'kal', 'is hafte', 'pichle hafte', 'is mahine', 'pichle mahine', 'is saal', 'pichle 7 din', 'ab tak', '', ''],
  bn: ['ajke', 'ajke', 'gotokal', 'ei soptahe', 'gato soptahe', 'ei mashe', 'gato mashe', 'ei bochor', 'ekhon porjonto', '', '']
};
const PRODUCTS = ['xproduct', 'xproduct', 'xproduct', 'xproduct', 'rice', 'atta', 'sugar', 'oil', 'soap', 'biscuits', 'milk', 'dal', 'tea', 'maggi', 'chawal', 'ghee'];
const CUSTOMERS = ['xcustomer', 'xcustomer', 'xcustomer', 'ravi', 'sunita', 'meera', 'rahim', 'priya', 'bose babu', 'sharma ji'];
const CATEGORIES = ['rent', 'electricity', 'transport', 'wages', 'salary', 'supplies', 'repairs', 'internet', 'packaging', 'tea and snacks'];
const MODES = {en: ['cash', 'upi', 'gpay', 'phonepe', 'credit', 'khata', 'online'], hi: ['cash', 'upi', 'udhaar', 'nagad', 'online'], bn: ['cash', 'upi', 'dhar', 'nagad', 'online']};
const PREFIX = {
  en: ['', '', '', '', 'please ', 'can you tell me ', 'tell me ', 'show me ', 'i want to know ', 'quickly ', 'hey ', 'could you check '],
  hi: ['', '', '', 'bhai ', 'zara ', 'batao ', 'mujhe batao ', 'dikhao '],
  bn: ['', '', '', 'dada ', 'ektu ', 'bolo ', 'amake bolo ', 'dekhao ']
};
const SUFFIX = {en: ['', '', '', '?', ' please', ' pls'], hi: ['', '', '?', ' batao', ' bhai', ' na'], bn: ['', '', '?', ' bolo', ' dada', ' to']};

const T = {
  sales: {
    en: ['how many orders [did i get|did we get|came in|were placed|have we had] {p}', 'how many (bills|invoices|sales|receipts) [did we make|were made|did i cut] {p}',
      '(total|my|our|the) sales {p}', 'what (were|was) (my|our|the) (sales|billing|turnover|total billing|takings) {p}', 'how much did (i|we) (sell|bill) {p}',
      'how much (xproduct|{product}) did (i|we) sell {p}', '{mode} sales {p}', '(number|count) of (orders|bills|sales) {p}', 'average (bill|order|ticket) (value|size) {p}',
      'sales (report|figure|total|numbers) {p}', 'how much business did (we|i) do {p}', '(billed|invoiced) amount {p}', 'what did we bill {p}', 'how much have we sold {p}',
      'how many customers (bought something|came|did we serve) {p}', 'units of {product} sold {p}', 'what did we sell {p}', '{p} (sales|orders|billing|turnover)',
      'show (me) (the) (sales|orders|bills) {p}', 'total {mode} billing {p}', 'how (much|many) {product} (went out|got sold|sold) {p}', 'list (completed|all) orders {p}',
      'what is the (sales|turnover) figure {p}', 'what is my turnover {p}', 'how much revenue did i make {p}', 'what is the total value of orders {p}',
      'i want to see (my|the) sales {p}', 'can i see (the) orders {p}', 'what were sales like {p}', 'how many sales [have i made|did the shop make] {p}', 'revenue {p}',
      'gross sales {p}', 'did we sell (any|much) {product} {p}', 'how many {product} were sold {p}', 'sale amount {p}', 'total value of bills {p}', 'how busy were sales {p}'],
    hi: ['{p} kitne order aaye', '{p} kitni bikri hui', '{p} kitna sale hua', '{p} kitne bill bane', '{p} kitne bill kate', '{p} ki (sale|bikri) batao', '{p} {product} kitna bika',
      '{p} kitne grahak aaye', '{p} {mode} me kitni bikri', '{p} ka total sale', '{p} kitne ka maal bika', 'bikri kitni hui {p}', '{p} order kitne hue',
      '{p} ka dhanda kitna hua', '{p} kitna becha', '{p} kul bikri', '{p} {product} ki bikri', 'sale kitni hai {p}', '{p} kitne customer ne kharida', '{p} galla kitna hua'],
    bn: ['{p} koyta order holo', '{p} koto bikri holo', '{p} koto sale holo', '{p} koyta bill holo', '{p} {product} koto bikri holo', '{p} koto bikri hoyeche',
      '{p} koyta order eseche', '{p} {mode} e koto bikri', '{p} er bikri koto', '{p} kotogulo bill kata holo', 'bikri koto {p}', '{p} mot bikri koto',
      '{p} koto takar bikri holo', '{p} koto becha holo', '{p} koyjon khoddar elo', '{p} {product} koto bechlam', 'sale koto {p}']
  },
  collections: {
    en: ['how much money (did i receive|came in|did customers pay|was collected|did we collect|did i take in) {p}', 'payments received {p}',
      '(total|my) (collections|receipts|takings) {p}', 'how much (cash|upi|money) (did i collect|came in|was received|did i get) {p}', '{mode} payments (received|collected) {p}',
      'how much did customers pay (me|us) {p}', '(khata|credit) (repayments|payments) (received|collected) {p}', 'money (collected|received) from customers {p}',
      'how much did i get paid {p}', 'amount (received|collected) {p}', 'what came in (through|by|via) {mode} {p}', 'how much was paid to me {p}',
      'collection (report|total|figure) {p}', 'show (me) (the) payments {p}', 'did i get any payments {p}', 'how much did {customer} pay {p}', 'receipts from customers {p}',
      'how much money (have i received|has come in) {p}', 'total money received {p}', 'how much did i collect in {mode} {p}', 'customer payments {p}', 'what did customers pay {p}',
      'how much of the credit was paid back {p}', 'money collected {p}', 'cash received {p}', 'how much came into the shop {p}', 'total amount collected {p}'],
    hi: ['{p} kitna paisa aaya', '{p} kitna paisa mila', '{p} kitni vasooli hui', '{p} kitni wasooli hui', 'customers ne {p} kitna paisa diya', '{p} {mode} me kitna aaya',
      '{p} kitna payment mila', '{p} kitna jama hua', '{p} udhaar ka kitna paisa wapas aaya', '{p} {customer} ne kitna diya', 'paisa kitna aaya {p}', '{p} kitni rakam aayi',
      '{p} grahakon se kitna mila', '{p} kitna collection hua', '{p} galle me kitna aaya'],
    bn: ['{p} koto taka pelam', '{p} koto taka elo', 'customer ra {p} koto taka dilo', '{p} koto taka joma porlo', '{p} {mode} e koto taka elo',
      '{p} koto payment pelam', '{p} dhar er koto taka pelam', '{p} {customer} koto dilo', 'taka koto pelam {p}', '{p} koto aday holo', '{p} khoddar ra koto dilo',
      '{p} koto taka hate elo', '{p} collection koto holo']
  },
  unpaid: {
    en: ['which (bills|invoices) are (not paid|unpaid|still unpaid|pending|not cleared)', '(unpaid|pending|outstanding|open|uncleared) (bills|invoices) {p}',
      'show (unpaid|partially paid|pending) (bills|invoices|orders)', 'which (orders|bills) (have not been|are not yet) paid', 'credit (bills|invoices) (not yet paid|pending|due)',
      'list (bills|invoices) with (balance due|pending payment|money due)', 'pending payments on (bills|invoices)', '(bills|invoices) (awaiting|waiting for) payment',
      'which invoices still have money due', 'partially paid (invoices|bills) {p}', 'show (my|all) dues by invoice', 'orders done but not paid {p}',
      'bills where payment is pending', 'which credit bills are open', 'invoices with balance remaining', 'bills not settled yet', 'show open credit bills {p}'],
    hi: ['kaun se bill ka paisa nahi aaya', 'udhaar wale bill dikhao', 'udhar (bill|bills) list', 'baaki (bill|bills) dikhao', 'kaun se bill pending hai',
      '{p} ke udhaar bill', 'kis bill ka payment baki hai', 'adhoore payment wale bill', 'kaunse bill ka paisa baaki hai', 'pending bill dikhao'],
    bn: ['baki bill gulo dekhao', 'kon kon bill er taka baki ache', 'kon invoice er payment baki', 'dhar er bill gulo dekhao', '{p} er baki bill',
      'kon bill er taka ekhono asheni', 'pending bill gulo', 'kon bill gulo shodh hoyni', 'baki thaka bill dekhao']
  },
  debtors: {
    en: ['who owes me (money|the most)', '(customer|khata) balances', 'how much does {customer} owe [me]', 'what does {customer} owe [me]',
      'total (receivables|khata outstanding|dues from customers|amount due from customers)', 'list (of) customers with (dues|balance)', 'how much is pending from (all) customers',
      'which customers owe (money|the most)', 'show khata (accounts|balances)', '{customer} balance', 'how much credit is outstanding', 'customer dues',
      'who has not paid me', 'how much money is stuck with customers', 'outstanding by customer', 'how much do customers owe me in total', 'receivables',
      'top debtors', 'which accounts have dues', 'balance of {customer}', 'how much is due from {customer}', 'total udhaar given to customers'],
    hi: ['kiske upar kitna udhaar hai', 'kis grahak ka kitna baaki hai', 'sabka total baaki kitna hai', '{customer} ka kitna baaki hai', 'kitna udhaar baaki hai',
      'kaun kaun udhaar le gaya', 'khata me kitna baki hai', 'grahakon ka baaki batao', '{customer} pe kitna udhaar', 'kis kis se paisa lena hai', 'bazar me kitna paisa phasa hai'],
    bn: ['kar kache koto taka paoa ache', 'kar kache sobcheye beshi dhar', 'customer der kache mot koto paona', '{customer} er kache koto baki',
      'dhar koto baki ache', 'ke ke taka dey ni', 'khatay koto baki', 'kar kach theke taka pabo', 'baki taka kar kache']
  },
  expenses: {
    en: ['how much (money) (has been spent|did i spend|was spent|did we spend|have i spent) {p}', '(total|my|shop|our) expenses {p}', 'what did i spend {p}',
      'how much did {category} cost {p}', '{category} (expense|expenses|paid|bill) {p}', 'show (my) {category} expense {p}', 'what were the (shop) running costs {p}',
      'expense (report|total|list) {p}', 'how much went on {category} {p}', 'what are my outgoings {p}', 'overheads {p}', 'shop costs {p}',
      'how much money has been expended {p}', 'spending {p}', 'list (my) expenses {p}', 'how much did i pay for {category} {p}', 'what have i spent money on {p}',
      'how much have i spent in total {p}', 'where did my money go {p}', 'total spend {p}', 'show (all) expenses {p}', 'what did the shop spend {p}',
      'how much did we pay (out|for bills) {p}', 'expenditure {p}', 'operating expenses {p}', 'how much was paid for {category} {p}'],
    hi: ['{p} kitna kharcha hua', '{p} ka kharch', 'dukaan ka kharcha {p}', '{p} {category} me kitna gaya', '{p} kitne paise kharch hue', 'kharcha kitna hua {p}',
      '{category} ka kharcha {p}', '{p} ke kharche dikhao', '{p} kitna kharch kiya', '{p} paisa kaha kharch hua', '{p} kul kharcha'],
    bn: ['{p} koto khoroch holo', '{p} dokaner khoroch koto', '{p} {category} e koto gelo', 'khoroch koto holo {p}', '{p} er khoroch dekhao', '{category} er khoroch {p}',
      '{p} koto taka khoroch korlam', '{p} mot khoroch', 'taka kothay khoroch holo {p}']
  },
  purchases: {
    en: ['how much stock did i buy {p}', '(supplier|purchase|vendor) bills {p}', 'what did i (buy|purchase) from (the) (wholesaler|supplier|distributor|vendor) {p}',
      'total (stock|inventory) purchases {p}', 'how much did i spend on (buying|restocking|purchasing) (stock|goods|xproduct|inventory) {p}', 'what did i pay (wholesalers|suppliers|distributors) {p}',
      'purchases {p}', 'how much {product} did i buy {p}', '(stock|goods) bought {p}', 'restock bills {p}', 'input purchases {p}', 'goods purchased {p}',
      'how much did i pay for new stock {p}', 'show (the) purchase register {p}', 'how much inventory came in {p}', 'what stock did we receive {p}',
      'purchase total {p}', 'how much did i pay the supplier {p}', 'stock purchase amount {p}', 'cost of goods bought {p}'],
    hi: ['{p} kitna maal kharida', '{p} kitne ka maal aaya', 'supplier ko kitna diya {p}', '{p} kitni khareedari hui', '{p} wholesale se kitna liya',
      '{p} {product} kitna kharida', 'maal ki khareed {p}', '{p} mandi se kitna maal liya', '{p} kitne ka stock mangaya', '{p} kharidi kitni'],
    bn: ['{p} koto maal kinlam', '{p} koto takar maal kena holo', 'mahajon ke koto dilam {p}', '{p} supplier ke koto dilam', '{p} {product} koto kinlam',
      'maal kena koto {p}', '{p} koto takar maal elo', '{p} paikar er kach theke koto nilam', '{p} kenakata koto']
  },
  cashflow: {
    en: ['money in and money out {p}', 'how much (money) came in and (how much) went out {p}', '(net) cash flow {p}', 'what is my net cash {p}', 'cash book {p}',
      'money book {p}', 'total in (vs|versus|and) out {p}', 'how much cash do i have left after (expenses|paying everything|all payments) {p}', 'income vs spending {p}',
      'show (all) receipts and payments {p}', 'inflow and outflow {p}', 'net money {p}', 'show my cash book for {p}', 'what is left after (spending|expenses) {p}',
      'how much money did i (end up with|keep) {p}', 'receipts minus payments {p}', 'cash position {p}', 'what did i take in and pay out {p}', 'all money movements {p}'],
    hi: ['kitna aaya kitna gaya {p}', '{p} kitna aaya aur kitna gaya', '{p} ka aana jaana kitna', '{p} ka cash hisaab', 'aamdani aur kharcha {p}', '{p} paisa aaya gaya',
      '{p} jama aur kharch', '{p} kitna bacha', 'aaya gaya hisaab {p}', '{p} galla hisaab'],
    bn: ['{p} koto elo ar koto gelo', '{p} taka elo gelo koto', '{p} aay byay er hisab', '{p} ayer byayer hisab', 'cash er hisab {p}', '{p} hate koto roilo',
      '{p} joma khoroch', 'elo gelo hisab {p}']
  },
  profit: {
    en: ['how much profit did (i|we) make {p}', 'what is my (profit|margin|profit margin) {p}', '(gross|net) profit {p}', 'am i (in profit|making a loss|making money|losing money) {p}',
      'did i make a (profit|loss) {p}', 'how much did i earn {p} after expenses', 'what are my earnings {p}', 'profit and loss {p}', 'p and l {p}',
      'how much did i make on {product} {p}', 'net income {p}', 'margin on sales {p}', 'what is my profit or loss {p}', 'how much did the shop earn {p}',
      'what did i actually make {p}', 'profit {p}', 'how profitable was the shop {p}', 'what is left as profit {p}', 'income after costs {p}', 'how much money did i make {p}'],
    hi: ['{p} kitna munafa hua', '{p} kitna fayda hua', '{p} munafa ya nuksaan', '{p} ki kamai kitni', '{p} kitna profit hua', '{p} nuksaan hua kya', 'kamai kitni hui {p}',
      '{p} kitna kamaya', '{p} bachat kitni hui', '{p} faida hua ya ghata', '{p} ghata hua kya', '{p} shudh munafa'],
    bn: ['{p} labh koto holo', '{p} koto labh holo', '{p} lokshan holo naki', '{p} koto profit holo', '{p} labh na lokshan', 'ay koto holo {p}', '{p} koto ayo holo',
      '{p} lav koto', '{p} kshoti holo naki', '{p} koto kamalam']
  },
  gst: {
    en: ['how much gst (do i have to pay|do i owe|is payable|did i collect|is due) {p}', 'gst (collected|payable|liability|report|due) {p}', 'input tax credit {p}',
      'output gst (vs|and) input gst {p}', 'tax collected on sales {p}', 'cgst and sgst {p}', 'how much tax (did i collect|do i pay|is due) {p}', 'gst to file {p}',
      'net gst {p}', 'what is my gst liability', 'gst summary {p}', 'gst on purchases {p}', 'gstr (1|3b) figures {p}', 'how much gst did customers pay {p}', 'gst return amount {p}',
      'total gst {p}', 'tax liability {p}'],
    hi: ['{p} kitna gst bharna hai', '{p} ka gst kitna', 'gst kitna jama karna hai', '{p} kitna tax bharna hai', '{p} gst kitna laga', '{p} gst kitna banta hai', 'gst ka hisaab {p}'],
    bn: ['{p} koto gst dite hobe', '{p} gst koto', '{p} koto tax dite hobe', 'gst koto jama dite hobe {p}', '{p} gst er hisab', '{p} koto kor dite hobe']
  },
  top_products: {
    en: ['which (item|product) sold the most {p}', '(best|top) (selling|sellers|selling items|selling products) {p}', 'top (3|5|10) (products|items) {p}', 'most popular (product|item) {p}',
      'which (product|item) made the most money {p}', 'which items give (me) the (highest|most) profit', 'what sells (best|the most)', 'fastest moving items {p}',
      'top products by (revenue|sales|units) {p}', 'what are my best sellers {p}', 'which products are selling well', 'what is my best product {p}',
      'which (product|item) brings (the most|most) revenue', 'highest selling (item|product) {p}', 'rank products by sales {p}', 'what are customers buying the most {p}',
      'which items are most in demand', 'product wise sales {p}'],
    hi: ['sabse zyada kya bika {p}', 'sabse jyada kaunsa saman bikta hai', '{p} top product kaunsa', 'kaunsa maal sabse zyada bika {p}', 'sabse accha kya bik raha hai',
      '{p} kaunsa item sabse zyada chala', 'kis cheez ki sabse zyada demand hai', 'sabse zyada kamai kis maal se'],
    bn: ['sobcheye beshi ki bikri holo {p}', 'kon jinis sobcheye beshi bikri hoy', '{p} sera product konta', 'kon maal beshi chole', 'sobcheye beshi bikri kon ta {p}',
      '{p} kon jinis beshi bikkri holo', 'kon maal e sobcheye beshi labh']
  },
  stock: {
    en: ['what is running low (in stock)', 'which items are (low|out of stock|finished|running out)', 'how (much|many) {product} (is|are) left', 'what do i need to (reorder|restock|order from supplier)',
      'is anything out of stock', '(total|current) (value|worth) of my (stock|inventory)', 'stock levels', 'inventory (status|report|value)',
      'how many (packets|bags|bottles) of {product} (are left|do i have)', 'what is my inventory worth', 'do i have {product} in stock', 'low stock (items|alert)',
      'what should i (restock|reorder)', 'current stock of {product}', 'how much stock do i have', 'which products need refilling', 'what is about to run out',
      'how much {product} is in the godown', 'stock (position|check)', 'items below reorder level', 'is {product} available'],
    hi: ['kaunsa maal khatam hone wala hai', 'kya kya khatam ho gaya', 'kitna {product} bacha hai', 'godown me kitna maal hai', 'stock me kya kam hai', '{product} kitna hai stock me',
      'kaunsa maal mangwana hai', '{product} hai kya', 'stock kitna hai', 'maal kitna pada hai', 'kya mangana padega'],
    bn: ['kon maal kom ache', 'kon kon jinis shesh hoye geche', 'dokane koto maal ache', '{product} koto ache', 'stock e ki kom ache', 'ki ki anate hobe', '{product} ache ki',
      'kon jinis furiye jacche', 'maal koto pore ache', 'stock koto ache']
  },
  invoice: {
    en: ['(show|open|find|get) invoice (#xnum|xnum|number xnum)', '(details|status) of (bill|invoice|order) (#xnum|xnum)', 'was (order|invoice|bill) xnum paid', 'payment details for (order|invoice) #xnum',
      'look up (invoice|bill) xnum', 'bill (number|no) xnum (details)', 'order #xnum payment status', 'show me (bill|invoice) number xnum', 'who paid invoice xnum', 'what was on bill xnum',
      'is invoice xnum (settled|cleared)', 'print bill xnum'],
    hi: ['bill xnum dikhao', 'xnum number bill dikhao', 'invoice xnum ka status', 'order #xnum ka payment hua kya', 'bill no xnum ki details', 'xnum wala bill'],
    bn: ['xnum number bill ta dekhao', 'bill xnum dekhao', 'invoice xnum er payment hoyeche', 'order #xnum er details', 'xnum er bill ta']
  },
  overview: {
    en: ['how was business {p}', 'how did the shop do {p}', '(give me) a summary (of) {p}', '(daily|weekly|monthly) summary', 'business (report|summary|update) (for) {p}',
      'how is my business doing {p}', 'dashboard summary', 'quick report {p}', 'overall (performance|picture) {p}', 'give me (todays|the) summary', 'how are things at the shop {p}',
      'shop performance {p}', 'full report {p}', 'key numbers {p}', 'sum up (the day|the week|the month)', 'how did we do {p}', 'overview {p}', 'what happened in the shop {p}',
      'end of day report', 'snapshot of the business {p}', 'brief me on {p}'],
    hi: ['{p} ka hisaab batao', '{p} dukaan kaisi chali', '{p} ka pura hisaab', '{p} ka report do', 'dhandha kaisa chal raha hai', '{p} ka summary', 'business kaisa raha {p}',
      '{p} ka lekha jokha', 'dukaan ka haal batao', '{p} sab milake kaisa raha'],
    bn: ['{p} er hisab dao', '{p} dokan kemon cholche', '{p} byabsa kemon holo', '{p} er report dao', '{p} er sob hisab', 'dokan kemon cholche', 'byabsa kemon cholche {p}',
      '{p} er puro hisab', 'dokaner khobor ki', '{p} sob mile kemon holo']
  },
  calculate: {
    en: ['what is xnum% gst on xnum', 'how much is xnum% (gst|tax) on xnum', 'gst on xnum at xnum%', 'xnum (times|x|into|multiplied by) xnum', 'what is xnum (plus|minus|divided by) xnum',
      'xnum + xnum + xnum', 'xnum - xnum', 'xnum * xnum', 'xnum / xnum', 'what is xnum (percent|%) of xnum', 'xnum% (discount|off) on xnum', 'price of xnum (bags|packets|units|kg) at xnum (each|per unit)',
      'if i buy at xnum and sell at xnum what is my (margin|profit|markup)', 'bought for xnum selling for xnum what is the (markup|margin)', 'calculate xnum (times|plus) xnum',
      'cost of xnum {product} at xnum each', 'how much is xnum plus xnum% gst', 'add xnum and xnum', 'subtract xnum from xnum', 'xnum minus xnum% discount',
      'total for xnum items at xnum rupees', 'what is xnum (by|over) xnum', 'margin if cost is xnum and price is xnum'],
    hi: ['xnum ka xnum percent kitna hai', 'xnum pe xnum percent gst kitna', 'xnum ka xnum% kitna hoga', 'xnum guna xnum', 'xnum aur xnum jodo', 'xnum% off on xnum kitna hoga',
      'xnum me kharida xnum me becha kitna fayda', 'xnum me se xnum ghatao', 'xnum ko xnum se bhag do'],
    bn: ['xnum er xnum percent koto', 'xnum e xnum percent gst koto', 'xnum gun xnum koto', 'xnum ar xnum jog koro', 'xnum e kinlam xnum e bechlam labh koto', 'xnum theke xnum biyog koro']
  },
  help: {
    en: ['hi', 'hello', 'hey', 'good morning', 'good evening', 'what can you do', 'what questions can i ask', 'how do i use this', 'help', 'who are you',
      'thanks', 'thank you', 'thanks a lot', 'ok thanks', 'bye', 'what can i ask you', 'how does this work', 'show me some examples', 'are you a bot', 'hi there',
      'what are you able to answer', 'what do you know about', 'guide me', 'what can you tell me', 'great thanks', 'good night', 'hey assistant'],
    hi: ['namaste', 'namaskar', 'tum kya kar sakte ho', 'aap kya kar sakte ho', 'kya puch sakta hu', 'dhanyavaad', 'shukriya', 'madad karo', 'kaise use karu', 'kaun ho tum',
      'kya kya bata sakte ho', 'theek hai dhanyavaad'],
    bn: ['nomoskar', 'tumi ki ki korte paro', 'ki jigges korte pari', 'dhonnobad', 'sahajyo koro', 'kivabe use korbo', 'tumi ke', 'ki ki jante paro', 'accha dhonnobad']
  },
  unsupported: {
    en: ['delete all my sales', 'change the price of xproduct', 'send a message to my supplier', 'post this on instagram', 'what is the stock market doing',
      'what is the price of gold', 'which shop sells cheap phones', 'how do i open a bank account', 'write a business plan', 'what is the population of india'],
    hi: ['mausam kaisa hai', 'kal mausam kaisa rahega', 'gaana bajao', 'ek joke sunao', 'cricket score kya hai', 'khana kaise banaye', 'train ka time kya hai',
      'share market kaisa hai', 'mera phone kaha hai', 'kahani sunao', 'news batao', 'film recommend karo', 'pizza order karo', 'alarm laga do', 'shayari sunao',
      'mujhe hindi sikhao', 'pm kaun hai', 'chai kaise banate hai', 'bijli kab aayegi', 'kal chhutti hai kya', 'sone ka bhav kya hai', 'petrol kitne ka hai'],
    bn: ['aj abohawa kemon', 'ekta gaan shonao', 'ekta golpo bolo', 'khela r score koto', 'ranna kivabe korbo', 'train kokhon chharbe', 'share bazar kemon',
      'amar phone kothay', 'khobor bolo', 'cinema bolo', 'pizza order koro', 'alarm dao', 'kobita shonao', 'mukhyamantri ke', 'kal chhuti ache ki', 'sonar dam koto']
  }
};

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (random, list) => list[Math.floor(random() * list.length)];

// Expands (a|b), [opt] and {slot}; groups may nest
function expand(template, random, fill) {
  let i = 0;
  function seq(stop) {
    let out = '';
    while (i < template.length && !stop.includes(template[i])) {
      const ch = template[i];
      if (ch === '(') { i++; const options = []; for (;;) { options.push(seq('|)')); if (template[i++] === ')') break; } out += pick(random, options); }
      else if (ch === '[') { i++; const inner = seq(']'); i++; if (random() < 0.5) out += inner; }
      else if (ch === '{') { const end = template.indexOf('}', i); out += fill(template.slice(i + 1, end)); i = end + 1; }
      else { out += ch; i++; }
    }
    return out;
  }
  return seq('');
}

function typo(text, random) {
  const ws = text.split(' ');
  const idx = ws.map((w, k) => (/^[a-z]{4,}$/.test(w) && !w.startsWith('x') ? k : -1)).filter(k => k >= 0);
  if (!idx.length) return text;
  const k = pick(random, idx), w = ws[k], j = 1 + Math.floor(random() * (w.length - 2));
  const edit = Math.floor(random() * 3);
  ws[k] = edit === 0 ? w.slice(0, j) + w.slice(j + 1) : edit === 1 ? w.slice(0, j) + w[j] + w.slice(j) : w.slice(0, j - 1) + w[j] + w[j - 1] + w.slice(j + 1);
  return ws.join(' ');
}

// Returns [[question, intent, templateKey], ...] without duplicates.
// skip(key) drops whole template lines, e.g. lines that can produce an evaluation question.
function generate({seed = 2026, perIntent = 420, skip = () => false} = {}) {
  const random = rng(seed);
  const rows = [], seen = new Set();
  for (const [intent, byLang] of Object.entries(T)) {
    const pool = [];
    for (const lang of ['en', 'hi', 'bn']) byLang[lang].forEach((t, k) => { const key = intent + ':' + lang + ':' + k; if (!skip(key)) pool.push([lang, t, key]); });
    if (!pool.length) continue;
    const target = intent === 'unsupported' ? pool.length * 3 : intent === 'help' || intent === 'invoice' ? Math.round(perIntent * 0.6) : perIntent;
    for (let attempt = 0, made = 0; made < target && attempt < target * 30; attempt++) {
      const [lang, template, key] = pool[Math.floor(random() * pool.length)];
      const fill = slot => slot === 'p' ? pick(random, PERIODS[lang]) : slot === 'product' ? pick(random, PRODUCTS) : slot === 'customer' ? pick(random, CUSTOMERS)
        : slot === 'category' ? pick(random, CATEGORIES) : slot === 'mode' ? pick(random, MODES[lang]) : '';
      const core = expand(template, random, fill);
      const wrapped = intent === 'help' || intent === 'unsupported' ? core : pick(random, PREFIX[lang]) + core + pick(random, SUFFIX[lang]);
      let text = wrapped.replace(/\s+/g, ' ').replace(/\s+\?/g, '?').trim();
      if (random() < 0.15) text = typo(text, random);
      if (seen.has(text)) continue;
      seen.add(text); rows.push([text, intent, key]); made++;
    }
  }
  return rows;
}

module.exports = {generate, expand, rng, TEMPLATES: T};
