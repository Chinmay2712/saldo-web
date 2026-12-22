// Browser companion: reads and writes the same records as the iPhone app.
// Text from the database is only ever put on the page with textContent.
import { adjust, balance, own, parseMoney, people } from './logic.js'

const URL_ = 'https://rhdkxlcxqrwwoembfoat.supabase.co', KEY = 'sb_publishable_7SHpeahrC4udjqLij92l-w_V28wQdSv'
const HUES = ['#3987E5', '#E0663F', '#2BA37B', '#BE8F17', '#9C6ADE', '#D85C8A', '#7F8F3A', '#1FA3B8']
const $ = id => document.getElementById(id)
const low = s => s ? String(s).toLowerCase() : null
let session = JSON.parse(localStorage.getItem('saldo') || 'null')
let rec = new Map(), cursor = null, shown = 60, editing = null, timer
const currency = localStorage.getItem('saldo.currency') || 'EUR'
const fmt = new Intl.NumberFormat(undefined, { style: 'currency', currency })
const money = c => fmt.format((c || 0) / 100)
const hue = i => HUES[((i % 8) + 8) % 8]

// ---------- server ----------
async function call(path, { method = 'GET', body, token, headers = {}, raw } = {}) {
  const r = await fetch(URL_ + path, { method, body: body && JSON.stringify(body), headers: { apikey: KEY, ...(token && { Authorization: 'Bearer ' + token }), ...(body && { 'Content-Type': 'application/json' }), ...headers } })
  if (raw && r.ok) return r.blob()
  const t = await r.text(), j = t ? JSON.parse(t) : null
  if (!r.ok) throw Object.assign(new Error(j?.msg || j?.error_description || j?.message || 'The server answered with error ' + r.status), { status: r.status })
  return j
}
function keep(j) {
  session = { access: j.access_token, refresh: j.refresh_token, until: Date.now() + j.expires_in * 1000, uid: j.user.id }
  localStorage.setItem('saldo', JSON.stringify(session))
}
async function token() {
  if (!session) throw new Error('Sign in again to continue.')
  if (session.until - Date.now() < 90e3) {
    try { keep(await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh } })) }
    catch (e) { if (e.status >= 400 && e.status < 404) { leave('Your login has expired. Sign in again.') } throw e }
  }
  return session.access
}
async function pull() {
  const since = cursor && new Date(new Date(cursor) - 120e3).toISOString()
  for (let offset = 0; ;) {
    const p = new URLSearchParams({ select: 'id,kind,data,deleted,updated_at,synced_at', order: 'synced_at.asc,id.asc', limit: 500, offset })
    if (since) p.set('synced_at', 'gt.' + since)
    const rows = await call('/rest/v1/records?' + p, { token: await token() })
    for (const r of rows) {
      const mine = rec.get(r.id)
      if (!mine || new Date(mine.updated_at) <= new Date(r.updated_at)) rec.set(r.id, r)
      cursor = r.synced_at
    }
    offset += rows.length
    if (rows.length < 500) break
  }
}
async function push(kind, data, deleted = false) {
  const id = low(data.id), old = rec.get(id)
  const at = new Date(Math.max(Date.now(), old ? +new Date(old.updated_at) + 1 : 0)).toISOString()
  const row = { id, kind, data: deleted ? {} : data, deleted, updated_at: at }
  await call('/rest/v1/records?on_conflict=user_id,id', { method: 'POST', body: [row], token: await token(), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } })
  rec.set(id, row)
}

// ---------- page ----------
const all = kind => [...rec.values()].filter(r => r.kind === kind && !r.deleted).map(r => r.data)
const byId = (kind, id) => { const r = rec.get(low(id)); return r && r.kind === kind && !r.deleted ? r.data : null }
function el(tag, props = {}, ...kids) { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e }
function bar(name, right, share, color, cls = '') {
  const i = el('i'); i.style.cssText = `width:${Math.min(100, Math.max(0, share * 100))}%;background:${color}`
  return el('div', {}, el('div', { className: 'row' }, el('span', { textContent: name }), el('span', { className: 'end num ' + cls, textContent: right })), el('div', { className: 'meter' }, i))
}
function options(sel, list, empty, value) {
  sel.replaceChildren(el('option', { value: '', textContent: empty }), ...list.map(x => el('option', { value: low(x.id), textContent: x.name })))
  sel.value = low(value) || ''
}
const order = (a, b) => a.order - b.order || a.name.localeCompare(b.name)

function draw() {
  const now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), 1), end = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  const txs = all('transaction'), accounts = all('account').sort(order), month = txs.filter(t => new Date(t.date) >= start && new Date(t.date) < end)
  const sum = k => month.filter(t => t.kind === k).reduce((s, t) => s + own(t), 0)
  $('net').textContent = money(accounts.reduce((s, a) => s + balance(a, txs, now), 0))
  $('flow').textContent = `This month: ${money(sum('income'))} in, ${money(sum('expense'))} out`
  $('cards').replaceChildren(...accounts.filter(a => !a.archived).map(a => {
    const c = el('div', { className: 'card' }, el('span', { textContent: a.name }), el('b', { textContent: money(balance(a, txs, now)) }))
    c.style.background = `linear-gradient(135deg,color-mix(in oklab,${hue(a.hue)} 78%,#000),color-mix(in oklab,${hue(a.hue)} 36%,#000))`
    return c
  }))
  const per = new Map()
  for (const t of month) if (t.kind === 'expense' && own(t)) { const k = low(t.categoryID) || ''; per.set(k, (per.get(k) || 0) + own(t)) }
  const cats = [...per].sort((a, b) => b[1] - a[1]), top = cats[0]?.[1] || 1
  $('cats').replaceChildren(...(cats.length ? cats.map(([id, c]) => { const k = byId('category', id); return bar(k?.name || 'No category', money(c), c / top, k ? hue(k.hue) : '#6E7F7B') }) : [el('span', { className: 'dim', textContent: 'Nothing spent yet.' })]))
  const budgets = all('budget').filter(b => b.cents > 0).sort((a, b) => !!a.categoryID - !!b.categoryID)
  $('budgetPanel').hidden = !budgets.length
  $('budgets').replaceChildren(...budgets.map(b => {
    const spent = b.categoryID ? per.get(low(b.categoryID)) || 0 : sum('expense'), left = b.cents - spent
    return bar(b.categoryID ? byId('category', b.categoryID)?.name || 'Category' : 'Everything', left >= 0 ? money(left) + ' left' : money(-left) + ' over', spent / b.cents, left < 0 ? 'var(--bad)' : 'var(--good)', left < 0 ? 'bad' : '')
  }))
  const goals = all('goal'); $('goalPanel').hidden = !goals.length
  $('goals').replaceChildren(...goals.map(g => bar(g.name, `${money(g.savedCents)} of ${money(g.targetCents)}`, g.targetCents ? g.savedCents / g.targetCents : 0, '#D9B36C')))
  const friends = people(txs); $('friendPanel').hidden = !friends.length
  $('friends').replaceChildren(...friends.map(p => el('div', { className: 'row' }, el('span', { textContent: p.name }), el('span', { className: 'end num ' + (p.cents > 0 ? 'good' : 'warn'), textContent: p.cents > 0 ? 'owes you ' + money(p.cents) : 'you owe ' + money(-p.cents) }))))
  options($('fa'), accounts, 'All accounts', $('fa').value); options($('fc'), all('category').sort(order), 'All categories', $('fc').value)
  $('shops').replaceChildren(...[...new Set(txs.map(t => t.merchant).filter(Boolean))].slice(0, 200).map(m => el('option', { value: m })))
  drawList(txs)
}
const abroad = t => t.foreign && new Intl.NumberFormat(undefined, { style: 'currency', currency: t.foreign.currency }).format(t.foreign.cents / 100)
const part = t => t.paidBy ? t.paidBy + ' paid' : t.shares?.length && 'your part ' + money(own(t))
function drawList(txs = all('transaction')) {
  const q = $('q').value.toLowerCase(), fa = $('fa').value, fc = $('fc').value
  const list = txs.filter(t => (!fa || low(t.accountID) === fa || low(t.toAccountID) === fa) && (!fc || low(t.categoryID) === fc) &&
    (!q || [t.merchant, t.note, ...(t.tags || []), t.settles, t.paidBy, ...(t.shares || []).map(s => s.person), byId('trip', t.tripID)?.name, ...(t.items || []).map(i => i.name), byId('category', t.categoryID)?.name].some(s => s?.toLowerCase().includes(q))))
    .sort((a, b) => new Date(b.date) - new Date(a.date))
  const out = []; let last
  for (const t of list.slice(0, shown)) {
    const day = new Date(t.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
    if (day !== last) { out.push(el('div', { className: 'day', textContent: day })); last = day }
    const c = byId('category', t.categoryID), sw = el('span', { className: 'sw' }); sw.style.background = c ? hue(c.hue) : '#6E7F7B'
    const title = t.kind === 'transfer' ? 'Transfer to ' + (byId('account', t.toAccountID)?.name || 'account') : t.settles ? (t.kind === 'income' ? t.settles + ' paid you back' : 'You paid ' + t.settles + ' back') : t.merchant || t.note || c?.name || 'Entry'
    const how = { manual: 'typed', voice: 'spoken', receipt: 'scanned', recurring: 'automatic', imported: 'imported' }[t.source]
    const b = el('button', { className: 'tx row', type: 'button', onclick: () => open(t) }, sw,
      el('span', {}, el('div', { textContent: title }), el('div', { className: 'dim', style: 'font-size:13px', textContent: [abroad(t), part(t), byId('account', t.accountID)?.name, c?.name, how].filter(Boolean).join(', ') })),
      el('span', { className: 'end num ' + (t.kind === 'income' ? 'good' : t.kind === 'transfer' ? 'dim' : ''), textContent: (t.kind === 'income' ? '+' : '') + money(t.cents) }))
    out.push(b)
  }
  if (!list.length) out.push(el('p', { className: 'dim', textContent: 'No entries match.' }))
  $('list').replaceChildren(...out); $('more').hidden = list.length <= shown
}

const F = $('form').elements
function shape() {
  const k = F.kind.value
  document.querySelectorAll('[data-not]').forEach(e => e.hidden = k === e.dataset.not)
  document.querySelectorAll('[data-only]').forEach(e => e.hidden = k !== e.dataset.only)
  $('whereLabel').textContent = k === 'income' ? 'From' : 'Where'
  options(F.categoryID, all('category').filter(c => !c.archived && c.income === (k === 'income')).sort(order), 'None', F.categoryID.value)
}
function open(t) {
  editing = t
  const accounts = all('account').filter(a => !a.archived || low(a.id) === low(t?.accountID) || low(a.id) === low(t?.toAccountID)).sort(order)
  $('dlgTitle').textContent = t ? 'Edit entry' : 'New entry'; $('formMsg').textContent = ''
  F.kind.value = t?.kind || 'expense'; F.amount.value = t ? (t.cents / 100).toFixed(2) : ''
  F.merchant.value = t?.merchant || ''; F.note.value = t?.note || ''
  options(F.accountID, accounts, 'None', t ? t.accountID : accounts[0]?.id); options(F.toAccountID, accounts, 'None', t?.toAccountID)
  shape(); F.categoryID.value = low(t?.categoryID) || ''
  const d = t ? new Date(t.date) : new Date(); F.date.value = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16)
  F.kind.disabled = !!t?.settles; F.accountID.parentElement.hidden = !!t?.paidBy
  $('extra').textContent = t ? [abroad(t) && 'Paid ' + abroad(t) + '.', t.shares?.length && 'Split with ' + t.shares.map(s => s.person + ' (' + money(s.cents) + ')').join(', ') + '. You can change the split in the iPhone app.', t.paidBy && t.paidBy + ' paid. The amount is your part.'].filter(Boolean).join(' ') : ''
  $('items').replaceChildren(...(t?.items || []).map(i => el('div', { className: 'row' }, el('span', { textContent: i.name }), el('span', { className: 'end num', textContent: money(i.cents) }))))
  $('photo').hidden = !t?.hasReceipt; $('del').hidden = !t; $('dlg').showModal()
}
async function refresh() {
  if (!session) return
  $('status').textContent = 'Syncing…'
  try { await pull(); draw(); $('status').textContent = 'Synced ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }
  catch (e) { $('status').textContent = e instanceof TypeError ? 'Offline' : e.message }
}
function leave(msg = '') {
  session = null; rec = new Map(); cursor = null; localStorage.removeItem('saldo'); clearInterval(timer)
  $('app').hidden = true; $('login').hidden = false; $('loginMsg').textContent = msg
}
function enter() { $('login').hidden = true; $('app').hidden = false; refresh(); clearInterval(timer); timer = setInterval(() => document.hidden || $('dlg').open || refresh(), 30e3) }

  $('loginForm').onsubmit = async e => {
    e.preventDefault(); const f = e.target.elements; $('loginMsg').textContent = ''
    try { keep(await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: f.email.value.trim(), password: f.password.value } })); e.target.reset(); enter() }
    catch (x) { $('loginMsg').textContent = x.message }
  }
  $('out').onclick = async () => { try { await call('/auth/v1/logout?scope=local', { method: 'POST', token: session.access }) } catch {} leave() }
  $('add').onclick = () => open(null); $('close').onclick = () => $('dlg').close(); F.kind.onchange = shape
  $('q').oninput = $('fa').onchange = $('fc').onchange = () => { shown = 60; drawList() }
  $('more').onclick = () => { shown += 100; drawList() }
  $('form').onsubmit = async e => {
    e.preventDefault()
    const cents = parseMoney(F.amount.value), kind = F.kind.value, up = v => v ? v.toUpperCase() : undefined
    if (!cents) return $('formMsg').textContent = 'Enter an amount above zero.'
    if (kind === 'transfer' && (!F.accountID.value || !F.toAccountID.value || F.accountID.value === F.toAccountID.value)) return $('formMsg').textContent = 'Choose two different accounts.'
    const iso = d => d.toISOString().replace(/\.\d+Z/, 'Z')
    const t = { tags: [], items: [], hasReceipt: false, source: 'manual', createdAt: iso(new Date()), id: crypto.randomUUID().toUpperCase(), ...editing,
      kind, cents, date: iso(new Date(F.date.value)), merchant: kind === 'transfer' ? '' : F.merchant.value.trim(), note: F.note.value.trim(),
      accountID: up(F.accountID.value), toAccountID: kind === 'transfer' ? up(F.toAccountID.value) : undefined, categoryID: kind === 'transfer' ? undefined : up(F.categoryID.value) }
    try { await push('transaction', adjust(t, editing)); $('dlg').close(); draw() } catch (x) { $('formMsg').textContent = 'Not saved: ' + x.message }
  }
  $('del').onclick = async () => { if (!confirm('Delete this entry?')) return; try { await push('transaction', editing, true); $('dlg').close(); draw() } catch (x) { $('formMsg').textContent = 'Not deleted: ' + x.message } }
  $('photo').onclick = async () => {
    const w = window.open('', '_blank')
    try { const b = await call(`/storage/v1/object/authenticated/receipts/${session.uid}/${low(editing.id)}.jpg`, { token: await token(), raw: true }); w.location = URL.createObjectURL(b) }
    catch { w?.close(); $('formMsg').textContent = "The photo couldn't be loaded." }
  }
  session ? enter() : leave()
