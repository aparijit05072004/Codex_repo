'use strict';

function resolveOwnerQuestion(question, previous, previousQuery, visibleRows) {
  const ordinal = /^\s*(?:open|show) (?:the )?(first|second|third|\d+)(?: one| invoice| bill)?[?.!]?\s*$/i.exec(question);
  if (ordinal) {
    const index = {first:1, second:2, third:3}[ordinal[1].toLowerCase()] || Number(ordinal[1]);
    const row = visibleRows[index-1];
    if (!row || !row.invoice) throw Error('Choose an invoice from your last report or enter its invoice number.');
    return 'invoice #'+row.invoice;
  }
  const period = /^\s*(?:and |what about )?(yesterday|today|this week|last week|this month|last month|last 7 days|all time)[?.!]?\s*$/i.exec(question);
  if (period && previous && ['sales','collections','expenses','unpaid','purchases','cashflow','profit','gst','top_products','overview'].includes(previous.intent)) {
    const filters = previousQuery.replace(/\b(today|aaj|yesterday|kal|last (?:7|seven) days|(?:this|last) (?:week|month)|all time|all dates|ever|\d{4}-\d{2}-\d{2})\b/gi,'')
      .replace(/[?.!]/g,'').trim();
    return filters+' '+period[1].toLowerCase();
  }
  return question;
}

if (typeof module !== 'undefined') module.exports = resolveOwnerQuestion;
