export interface InvoiceItem {
  name: string;
  sku: string;
  quantity: number;
  unit: string;
  price: number;
  gstRate: number;
  variantLabel?: string;
  shade?: string;
  hsnCode?: string;
}

export interface InvoiceData {
  invoiceNumber: string;
  orderId: string;
  date: string;
  gstin: string;
  buyerName: string;
  buyerAddress: string;
  buyerState?: string;
  buyerPincode: string;
  items: InvoiceItem[];
  subtotal: number;
  discount?: number;
  gst: number;
  shipping: number;
  total: number;
  paymentMethod?: string;
  paymentStatus?: string;
}

const SELLER_NAME = "MODIT Materials Private Limited";
const SELLER_GSTIN = "09AAACM0000A1Z5";
const SELLER_STATE_CODE = "09";
const SELLER_ADDRESS = "Sector 62 Fulfillment Hub, Noida, Uttar Pradesh — 201301";

function inferHsn(sku: string, name: string): string {
  const s = `${sku} ${name}`.toUpperCase();
  if (/CEM|OPC|PPC|CEMENT/.test(s)) return "2523";
  if (/PAI|EMULSION|PRIMER|PUTTY|DISTEMPER/.test(s)) return "3209";
  if (/TIL|ADHESIVE|GROUT/.test(s)) return "6907";
  if (/STL|TMT|REBAR|STEEL/.test(s)) return "7214";
  if (/LED|LIGHT|BULB|BATTEN|PANEL/.test(s)) return "9405";
  if (/WIRE|MCB|SWITCH|CABLE|ELEC/.test(s)) return "8536";
  if (/PLY|LAMINATE|DOOR/.test(s)) return "4412";
  if (/PVC|CPVC|PIPE/.test(s)) return "3917";
  return "6815";
}

/** Escape user/catalog-provided strings before interpolating into invoice
 * HTML (the file may be opened as a document in a same-origin window). */
function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function gstBreakdown(items: InvoiceItem[]) {
  const map = new Map<number, { taxable: number; gst: number }>();
  items.forEach((i) => {
    const base = i.price * i.quantity;
    const gst = base * (i.gstRate / 100);
    const prev = map.get(i.gstRate) ?? { taxable: 0, gst: 0 };
    map.set(i.gstRate, { taxable: prev.taxable + base, gst: prev.gst + gst });
  });
  return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
}

export function renderInvoiceHtml(data: InvoiceData): string {
  const rows = gstBreakdown(data.items);
  const buyerGstin = data.gstin.trim().toUpperCase();
  const buyerStateCode = /^[0-9]{2}/.test(buyerGstin) ? buyerGstin.slice(0, 2) : "";
  const isIntraState = !buyerStateCode || buyerStateCode === SELLER_STATE_CODE;
  const discount = Number(data.discount ?? 0);

  const itemsRows = data.items
    .map(
      (i, idx) => {
        const meta = [i.variantLabel, i.shade].filter(Boolean).join(" · ");
        const hsn = i.hsnCode || inferHsn(i.sku, i.name);
        return `<tr>
        <td style="padding:8px;border:1px solid #DDD6EE;font-size:12px;">${idx + 1}</td>
        <td style="padding:8px;border:1px solid #DDD6EE;font-size:12px;">${esc(i.name)}${meta ? `<br/><span style="color:#2D1B69;font-weight:bold;">${esc(meta)}</span>` : ""}<br/><span style="color:#9B8CB5">SKU: ${esc(i.sku)} · HSN: ${esc(hsn)}</span></td>
        <td style="padding:8px;border:1px solid #DDD6EE;font-size:12px;text-align:center;">${i.quantity} ${esc(i.unit)}</td>
        <td style="padding:8px;border:1px solid #DDD6EE;font-size:12px;text-align:right;">₹${i.price.toLocaleString("en-IN")}</td>
        <td style="padding:8px;border:1px solid #DDD6EE;font-size:12px;text-align:right;">₹${(i.price * i.quantity).toLocaleString("en-IN")}</td>
        <td style="padding:8px;border:1px solid #DDD6EE;font-size:12px;text-align:center;">${i.gstRate}%</td>
        <td style="padding:8px;border:1px solid #DDD6EE;font-size:12px;text-align:right;">₹${(i.price * i.quantity * (i.gstRate / 100)).toLocaleString("en-IN")}</td>
      </tr>`;
      }
    )
    .join("");

  const gstRows = rows
    .map(
      ([rate, v]) => `<tr>
        <td style="padding:8px;border:1px solid #DDD6EE;font-size:12px;text-align:center;">${rate}%</td>
        <td style="padding:8px;border:1px solid #DDD6EE;font-size:12px;text-align:right;">₹${v.taxable.toLocaleString("en-IN")}</td>
        ${
          isIntraState
            ? `<td style="padding:8px;border:1px solid #DDD6EE;font-size:12px;text-align:right;">₹${(v.gst / 2).toLocaleString("en-IN")} (${rate / 2}%)</td>
               <td style="padding:8px;border:1px solid #DDD6EE;font-size:12px;text-align:right;">₹${(v.gst / 2).toLocaleString("en-IN")} (${rate / 2}%)</td>`
            : `<td style="padding:8px;border:1px solid #DDD6EE;font-size:12px;text-align:right;">₹${v.gst.toLocaleString("en-IN")} (${rate}%)</td>`
        }
        <td style="padding:8px;border:1px solid #DDD6EE;font-size:12px;text-align:right;">₹${v.gst.toLocaleString("en-IN")}</td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Tax Invoice ${esc(data.invoiceNumber)}</title>
<style>@media print{body{margin:16px}@page{size:A4;margin:14mm}}</style></head>
<body style="font-family:Arial,sans-serif;color:#150726;margin:36px;max-width:860px;">
<div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #2D1B69;padding-bottom:14px;margin-bottom:16px;">
  <div>
    <h1 style="color:#2D1B69;font-size:22px;margin:0 0 4px;">TAX INVOICE</h1>
    <p style="font-size:13px;font-weight:bold;margin:0;">${esc(SELLER_NAME)}</p>
    <p style="color:#6B5B83;font-size:11px;margin:2px 0 0;">${esc(SELLER_ADDRESS)}</p>
    <p style="font-size:11px;margin:2px 0 0;"><strong>Seller GSTIN:</strong> ${esc(SELLER_GSTIN)}</p>
  </div>
  <div style="text-align:right;font-size:12px;">
    <p style="margin:0 0 3px;"><strong>Invoice No:</strong> ${esc(data.invoiceNumber)}</p>
    <p style="margin:0 0 3px;"><strong>Order Ref:</strong> ${esc(data.orderId)}</p>
    <p style="margin:0 0 3px;"><strong>Date:</strong> ${esc(data.date)}</p>
    ${data.paymentStatus ? `<p style="margin:0;"><strong>Payment:</strong> ${esc(data.paymentStatus.toUpperCase())}${data.paymentMethod ? ` (${esc(data.paymentMethod)})` : ""}</p>` : ""}
  </div>
</div>

<div style="background:#F8F6FC;border:1px solid #DDD6EE;border-radius:8px;padding:12px;margin-bottom:18px;font-size:12px;">
  <p style="margin:0 0 4px;"><strong>Bill To:</strong> ${esc(data.buyerName)}</p>
  <p style="margin:0 0 4px;"><strong>Buyer GSTIN:</strong> ${esc(buyerGstin) || "Unregistered (B2C)"}</p>
  <p style="margin:0;"><strong>Place of Supply / Address:</strong> ${esc(data.buyerAddress)} — ${esc(data.buyerPincode)}</p>
</div>

<table style="border-collapse:collapse;width:100%;">
<thead><tr style="background:#F0ECF9;">
<th style="padding:8px;border:1px solid #DDD6EE;font-size:11px;text-align:left;">#</th>
<th style="padding:8px;border:1px solid #DDD6EE;font-size:11px;text-align:left;">Item / HSN</th>
<th style="padding:8px;border:1px solid #DDD6EE;font-size:11px;">Qty</th>
<th style="padding:8px;border:1px solid #DDD6EE;font-size:11px;">Rate</th>
<th style="padding:8px;border:1px solid #DDD6EE;font-size:11px;">Taxable</th>
<th style="padding:8px;border:1px solid #DDD6EE;font-size:11px;">GST%</th>
<th style="padding:8px;border:1px solid #DDD6EE;font-size:11px;">Tax Amt</th>
</tr></thead>
<tbody>${itemsRows}</tbody>
</table>

<table style="border-collapse:collapse;width:100%;margin-top:16px;">
<thead><tr style="background:#7CB518;color:white;">
<th style="padding:8px;border:1px solid #5a8010;font-size:11px;">GST Slab</th>
<th style="padding:8px;border:1px solid #5a8010;font-size:11px;">Taxable Value</th>
${
  isIntraState
    ? `<th style="padding:8px;border:1px solid #5a8010;font-size:11px;">CGST</th>
       <th style="padding:8px;border:1px solid #5a8010;font-size:11px;">SGST</th>`
    : `<th style="padding:8px;border:1px solid #5a8010;font-size:11px;">IGST</th>`
}
<th style="padding:8px;border:1px solid #5a8010;font-size:11px;">Total Tax</th>
</tr></thead>
<tbody>${gstRows}</tbody>
</table>

<table style="width:100%;margin-top:20px;border-collapse:collapse;">
<tr><td style="padding:6px;font-size:13px;">Subtotal</td><td style="padding:6px;font-size:13px;text-align:right;">₹${data.subtotal.toLocaleString("en-IN")}</td></tr>
${discount > 0 ? `<tr><td style="padding:6px;font-size:13px;color:#5a8010;">Coupon Discount</td><td style="padding:6px;font-size:13px;text-align:right;color:#5a8010;">-₹${discount.toLocaleString("en-IN")}</td></tr>` : ""}
<tr><td style="padding:6px;font-size:13px;">GST Total</td><td style="padding:6px;font-size:13px;text-align:right;">₹${data.gst.toLocaleString("en-IN")}</td></tr>
<tr><td style="padding:6px;font-size:13px;">Shipping</td><td style="padding:6px;font-size:13px;text-align:right;">${data.shipping > 0 ? `₹${data.shipping.toLocaleString("en-IN")}` : "FREE"}</td></tr>
<tr><td style="padding:8px;font-size:16px;font-weight:bold;border-top:2px solid #2D1B69;">Grand Total</td><td style="padding:8px;font-size:16px;font-weight:bold;text-align:right;border-top:2px solid #2D1B69;">₹${data.total.toLocaleString("en-IN")}</td></tr>
</table>
<p style="margin-top:24px;font-size:11px;color:#9B8CB5;">This is a computer generated GST tax invoice under the CGST/IGST Act. Registered buyers can claim ITC using Buyer GSTIN above. Support: support@modit.in</p>
</body></html>`;
}

export function printInvoicePdf(data: InvoiceData) {
  const w = window.open("", "_blank");
  if (!w) return downloadInvoiceHtml(data);
  w.opener = null;
  w.document.open();
  w.document.write(renderInvoiceHtml(data));
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 250);
}

export function downloadInvoiceHtml(data: InvoiceData) {
  const html = renderInvoiceHtml(data);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${data.invoiceNumber}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function printInvoiceHtml(data: InvoiceData) {
  const html = renderInvoiceHtml(data);
  const win = window.open("", "_blank", "width=800,height=900");
  if (!win) return;
  win.opener = null;
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 300);
}