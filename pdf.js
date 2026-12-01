// HTML templates rendered to PDF with expo-print.
const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const BASE_CSS = `
  @page { margin: 40px 44px; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, 'Inter', 'Helvetica Neue', Roboto, Arial, sans-serif; color: #111114; font-size: 12px; margin: 0; }
  .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; }
  .brand { display: flex; align-items: center; gap: 10px; }
  .logo { width: 34px; height: 34px; border-radius: 10px; background: #AB9FF2; color: #0C0C0E; font-weight: 800; font-size: 19px; display: flex; align-items: center; justify-content: center; }
  .bname { font-size: 16px; font-weight: 700; }
  .bmeta { color: #6B6B76; font-size: 11px; line-height: 1.5; margin-top: 2px; }
  .doc { text-align: right; }
  .doctitle { font-size: 26px; font-weight: 800; letter-spacing: -0.5px; }
  .docmeta { color: #6B6B76; font-size: 11px; line-height: 1.6; margin-top: 4px; }
  .rule { height: 3px; background: #AB9FF2; border-radius: 2px; margin: 22px 0 20px; }
  .label { color: #8A8A94; font-size: 10px; letter-spacing: 1px; text-transform: uppercase; font-weight: 700; }
  .cards { display: flex; gap: 10px; margin: 18px 0 22px; }
  .card { flex: 1; background: #F5F4FA; border-radius: 10px; padding: 12px 14px; }
  .card .v { font-size: 16px; font-weight: 700; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; color: #8A8A94; font-size: 10px; letter-spacing: 0.8px; text-transform: uppercase; font-weight: 700; padding: 8px 8px; border-bottom: 1px solid #E4E3EA; }
  td { padding: 10px 8px; border-bottom: 1px solid #F0EFF4; vertical-align: top; }
  th.r, td.r { text-align: right; }
  .neg { color: #E0263A; }
  .pos { color: #0EA868; }
  .muted { color: #8A8A94; }
  .foot { margin-top: 28px; color: #A0A0AA; font-size: 10px; text-align: center; }
`;

function header(business, title, metaLines) {
  const initial = (business.name || 'S').trim()[0]?.toUpperCase() || 'S';
  const bmeta = [business.email, business.address].filter(Boolean).map(esc).join('<br/>');
  return `
  <div class="top">
    <div class="brand">
      ${business.logo ? `<img src="${business.logo}" style="width:44px;height:44px;border-radius:10px;object-fit:cover"/>` : `<div class="logo">${esc(initial)}</div>`}
      <div>
        <div class="bname">${esc(business.name || 'Settle')}</div>
        ${bmeta ? `<div class="bmeta">${bmeta}</div>` : ''}
      </div>
    </div>
    <div class="doc">
      <div class="doctitle">${esc(title)}</div>
      <div class="docmeta">${metaLines.map(esc).join('<br/>')}</div>
    </div>
  </div>
  <div class="rule"></div>`;
}

export function statementHTML({ business, scopeName, rangeLabel, periodLabel, generatedLabel, summary, rows, isAll, money, interestNote }) {
  const body = rows.length
    ? rows
        .map(
          (r) => `<tr>
        <td class="num muted">${esc(r.date)}</td>
        <td>${isAll ? `<b>${esc(r.contact)}</b><br/>` : ''}${esc(r.desc)}</td>
        <td class="r num neg">${r.type === 'gave' ? esc(money(r.amount)) : ''}</td>
        <td class="r num pos">${r.type === 'got' ? esc(money(r.amount)) : ''}</td>
        <td class="r num"><b>${esc(money(r.run, r.run < 0))}</b></td>
      </tr>`
        )
        .join('')
    : `<tr><td colspan="5" class="muted" style="text-align:center;padding:30px">No transactions in this period.</td></tr>`;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>${BASE_CSS}</style></head><body>
  ${header(business, 'Statement', [periodLabel, rangeLabel])}
  <div class="label">Account</div>
  <div style="font-size:15px;font-weight:700;margin-top:4px">${esc(scopeName)}</div>
  <div class="cards">
    <div class="card"><div class="label">Opening balance</div><div class="v num">${esc(money(summary.opening, summary.opening < 0))}</div></div>
    <div class="card"><div class="label">Total given</div><div class="v num neg">${esc(money(summary.gave))}</div></div>
    <div class="card"><div class="label">Total received</div><div class="v num pos">${esc(money(summary.got))}</div></div>
    ${summary.interest ? `<div class="card"><div class="label">Interest to date</div><div class="v num" style="color:#5B47D6">${esc(money(summary.interest, true))}</div></div>` : ''}
    <div class="card" style="background:#EEEBFD"><div class="label">Closing balance</div><div class="v num">${esc(money(summary.closing, summary.closing < 0))}</div></div>
  </div>
  <table>
    <thead><tr><th style="width:18%">Date</th><th>Description</th><th class="r" style="width:14%">Given</th><th class="r" style="width:14%">Received</th><th class="r" style="width:16%">Balance</th></tr></thead>
    <tbody>${body}${
      summary.interest
        ? `<tr><td class="num muted">${esc(generatedLabel.split(',').slice(0, 2).join(','))}</td><td><b>Interest accrued to date</b>${interestNote ? `<br/><span class="muted">${esc(interestNote)}</span>` : ''}</td><td></td><td></td><td class="r num"><b>${esc(money(summary.closing, summary.closing < 0))}</b></td></tr>`
        : ''
    }</tbody>
  </table>
  <div class="muted" style="margin-top:14px;font-size:10px">Positive balance = owed to ${esc(business.name || 'you')}. Negative balance = owed by ${esc(business.name || 'you')}.</div>
  <div class="foot">Generated ${esc(generatedLabel)} · Settle</div>
  </body></html>`;
}

export function invoiceHTML({ business, invoice, contact, totals, paid = 0, due, issueLabel, dueLabel, statusLabel, status, money }) {
  const STAMP = {
    paid: ['#DDF7EA', '#0EA868'],
    overdue: ['#FDE3E6', '#E0263A'],
    partial: ['#FFF0DC', '#B86A00'],
    unpaid: ['#EEEBFD', '#5B47D6'],
  }[status || 'unpaid'];
  const balance = due ?? totals.total - paid;
  const items = invoice.items
    .map(
      (it) => `<tr>
      <td>${esc(it.desc || 'Item')}</td>
      <td class="r num">${esc(it.qty)}</td>
      <td class="r num">${esc(money(it.price))}</td>
      <td class="r num"><b>${esc(money(it.qty * it.price))}</b></td>
    </tr>`
    )
    .join('');
  const isPaid = status === 'paid';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>${BASE_CSS}
    .bill { display: flex; justify-content: space-between; margin-bottom: 22px; }
    .totals { margin-left: auto; width: 46%; margin-top: 14px; }
    .totals div { display: flex; justify-content: space-between; padding: 6px 8px; }
    .grand { background: #0C0C0E; color: #fff; border-radius: 10px; padding: 12px 14px !important; margin-top: 6px; font-size: 15px; font-weight: 800; }
    .stamp { display: inline-block; padding: 4px 10px; border-radius: 20px; font-size: 10px; font-weight: 800; letter-spacing: 1px; }
  </style></head><body>
  ${header(business, 'Invoice', [invoice.number, `Issued ${issueLabel}`, `Due ${dueLabel}`])}
  <div class="bill">
    <div>
      <div class="label">Bill to</div>
      <div style="font-size:15px;font-weight:700;margin-top:4px">${esc(contact?.name || '')}</div>
      ${contact?.phone ? `<div class="muted" style="margin-top:2px">${esc(contact.phone)}</div>` : ''}
    </div>
    <div style="text-align:right">
      <div class="label">Status</div>
      <div style="margin-top:6px"><span class="stamp" style="background:${STAMP[0]};color:${STAMP[1]}">${esc(statusLabel)}</span></div>
    </div>
  </div>
  <table>
    <thead><tr><th>Description</th><th class="r" style="width:10%">Qty</th><th class="r" style="width:18%">Price</th><th class="r" style="width:18%">Amount</th></tr></thead>
    <tbody>${items}</tbody>
  </table>
  <div class="totals">
    <div><span class="muted">Subtotal</span><span class="num">${esc(money(totals.subtotal))}</span></div>
    ${invoice.taxRate ? `<div><span class="muted">Tax (${esc(invoice.taxRate)}%)</span><span class="num">${esc(money(totals.tax))}</span></div>` : ''}
    <div><span style="font-weight:700">Total</span><span class="num" style="font-weight:700">${esc(money(totals.total))}</span></div>
    ${paid > 0 && !isPaid ? `<div><span class="muted">Paid</span><span class="num" style="color:#0EA868">−${esc(money(paid))}</span></div>` : ''}
    <div class="grand"><span>${isPaid ? 'Paid in full' : 'Balance due'}</span><span class="num">${esc(money(isPaid ? totals.total : balance))}</span></div>
  </div>
  ${
    invoice.payLink && !isPaid
      ? `<div style="margin-top:22px;padding:14px 16px;border-radius:10px;background:#F5F4FA;display:flex;justify-content:space-between;align-items:center">
          <div><div class="label">Pay online</div><div style="margin-top:4px;word-break:break-all"><a href="${esc(invoice.payLink)}" style="color:#5B47D6;font-weight:700;text-decoration:none">${esc(invoice.payLink)}</a></div></div>
        </div>`
      : ''
  }
  ${invoice.notes ? `<div style="margin-top:26px"><div class="label">Notes</div><div style="margin-top:6px;line-height:1.6;white-space:pre-wrap">${esc(invoice.notes)}</div></div>` : ''}
  <div class="foot">Thank you for your business · Created with Settle</div>
  </body></html>`;
}
