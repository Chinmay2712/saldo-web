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
