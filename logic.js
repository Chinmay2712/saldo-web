// Pure helpers, tested in logic.test.mjs.
const low = s => s ? String(s).toLowerCase() : null
export function parseMoney(raw) {
  const s = String(raw).replace(/[^\d.,]/g, '')
  if (!/\d/.test(s)) return null
  const i = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','))
  const tail = i < 0 ? '' : s.slice(i + 1)
  const cut = i >= 0 && tail.length <= 2
  const whole = (cut ? s.slice(0, i) : s).replace(/\D/g, '') || '0'
  return Number(whole) * 100 + Number((cut ? tail : '').padEnd(2, '0'))
}
export function effect(t, id) {
  if (t.kind === 'transfer') return (low(t.toAccountID) === id ? t.cents : 0) - (low(t.accountID) === id ? t.cents : 0)
  if (low(t.accountID) !== id) return 0
  return t.kind === 'income' ? t.cents : -t.cents
}
export function balance(account, txs, now = new Date()) {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return txs.reduce((s, t) => s + (new Date(t.date) < end ? effect(t, low(account.id)) : 0), account.openingCents || 0)
}
// Same rules as Sharing.swift in the app: a shared bill counts with your part
// only, and paying each other back is neither income nor spending.
const shared = t => (t.shares || []).reduce((s, x) => s + x.cents, 0)
export function own(t) {
  if (t.settles) return 0
  return t.kind === 'expense' ? Math.max(0, t.cents - shared(t)) : t.cents
}
export function people(txs) {
  const out = new Map()
  const add = (name, cents) => { const k = name.trim().toLowerCase(), p = out.get(k) || { name: name.trim(), cents: 0 }; p.cents += cents; out.set(k, p) }
  for (const t of txs) {
    if (t.settles) add(t.settles, t.kind === 'income' ? -t.cents : t.cents)
    else if (t.kind !== 'expense') continue
    else if (t.paidBy) add(t.paidBy, -t.cents)
    else for (const s of t.shares || []) add(s.person, s.cents)
  }
  return [...out.values()].filter(p => p.cents).sort((a, b) => b.cents - a.cents)
}
/** Keeps a split and an exchange rate right when the amount or type is edited. */
export function adjust(t, old) {
  const x = { ...t }
  if (x.kind !== 'expense') { delete x.shares; delete x.paidBy }
  if (x.kind === 'transfer') { delete x.foreign; delete x.tripID }
  if (x.paidBy) delete x.accountID
  if (x.settles) { delete x.categoryID; x.merchant = '' }
  if (old && x.cents !== old.cents) {
    if (x.foreign) x.foreign = { ...x.foreign, rate: x.cents / x.foreign.cents }
    if (x.shares?.length) {
      const mine = old.cents - shared(old), n = x.shares.length
      if (x.shares.every(s => Math.abs(s.cents - mine) <= n)) x.shares = x.shares.map(s => ({ ...s, cents: Math.floor(x.cents / (n + 1)) }))
      else if (shared(x) > x.cents) throw new Error("Your friends' parts are larger than this amount. Change the split in the iPhone app first.")
    }
  }
  return x
}
