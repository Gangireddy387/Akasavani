export function buildUpiPayUrl(opts: {
  vpa: string;
  payee: string;
  amount: number;
  note: string;
}) {
  const params = new URLSearchParams({
    pa: opts.vpa,
    pn: opts.payee,
    am: opts.amount.toFixed(2),
    tn: opts.note,
    cu: "INR",
  });
  return `upi://pay?${params.toString()}`;
}

export function formatRupees(paise: number) {
  return `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}
