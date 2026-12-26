const cards = [...document.querySelectorAll('.card')]
const filters = document.querySelectorAll('.filters button')
const addButtons = document.querySelectorAll('.add')
const bag = document.querySelector('.bag')
const dialog = document.querySelector('#cart')
const lines = document.querySelector('#lines')
const template = document.querySelector('#line')
const notice = document.querySelector('#notice')
const cartStatus = document.querySelector('#cart-status')
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('pes-winter-cart') : null
const format = new Intl.NumberFormat('uk-UA')
const limit = 99

const products = cards.map(card => ({
  id: card.querySelector('.add').dataset.id,
  name: card.querySelector('h3').textContent,
  price: parseInt(card.querySelector('strong').textContent, 10),
  image: card.querySelector('img').getAttribute('src')
}))

let cart = {}
let database

for (const button of filters) {
  button.addEventListener('click', () => {
    const pet = button.dataset.pet
    for (const filter of filters) {
      filter.setAttribute('aria-pressed', String(filter === button))
    }
    for (const card of cards) {
      const category = card.dataset.category
      card.hidden = pet !== 'all' && category !== 'both' && pet !== category
    }
    const visible = cards.filter(card => !card.hidden).length
    document.querySelector('#results').textContent = 'Показано товарів: ' + visible
  })
}

function money(value) {
  return format.format(value) + ' ₴'
}

function makeLine(product, quantity) {
  const line = template.content.firstElementChild.cloneNode(true)
  line.dataset.id = product.id
  line.querySelector('.thumb').src = product.image
  line.querySelector('h3').textContent = product.name
  line.querySelector('p').textContent = money(product.price)
  line.querySelector('.stepper span').textContent = quantity
  const labels = { increase: 'Збільшити кількість', decrease: 'Зменшити кількість', remove: 'Видалити' }
  for (const button of line.querySelectorAll('button')) {
    const action = button.dataset.action
    button.setAttribute('aria-label', labels[action] + ' — ' + product.name)
    button.disabled = action === 'increase' && quantity >= limit
  }
  return line
}

function renderCart() {
  const focused = document.activeElement
  const row = focused.closest('.line')
  const index = [...lines.children].indexOf(row)
  let count = 0
  let total = 0
  const items = []
  for (const product of products) {
    const quantity = cart[product.id]
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > limit) continue
    count += quantity
    total += quantity * product.price
    items.push(makeLine(product, quantity))
  }
  document.querySelector('#count').textContent = count
  document.querySelector('#sum').textContent = money(total)
  document.querySelector('#empty').hidden = count > 0
  document.querySelector('#filled').hidden = count === 0
  lines.replaceChildren(...items)
  bag.disabled = false
  for (const button of addButtons) button.disabled = false

  if (!dialog.open || !row) return
  const replacement = items.find(item => item.dataset.id === row.dataset.id) || items[Math.min(index, items.length - 1)]
  const action = replacement?.querySelector('[data-action="' + focused.dataset.action + '"]:enabled')
  const next = action || replacement?.querySelector('button:enabled') || document.querySelector('#empty button')
  next.focus({ preventScroll: true })
}

function updateCart(items, id, action) {
  const previous = items[id] || 0
  if (action === 'increase') items[id] = Math.min(previous + 1, limit)
  if (action === 'decrease') items[id] = previous - 1
  if (action === 'remove' || items[id] <= 0) delete items[id]
  cartStatus.textContent = previous >= limit && action === 'increase' ? 'Максимум 99 одиниць товару.' : ''
}

function useMemory() {
  database?.close()
  database = null
  notice.textContent = 'Сховище браузера недоступне. Кошик діятиме до оновлення сторінки.'
  renderCart()
}

function changeCart(id, action) {
  if (!database) {
    if (id) updateCart(cart, id, action)
    renderCart()
    return
  }
  const transaction = database.transaction('cart', id ? 'readwrite' : 'readonly')
  const store = transaction.objectStore('cart')
  const request = store.get('items')
  request.onsuccess = () => {
    const items = request.result || {}
    if (id) {
      updateCart(items, id, action)
      store.put(items, 'items')
    }
    cart = items
    renderCart()
  }
  transaction.oncomplete = () => {
    if (id) channel?.postMessage('changed')
  }
  transaction.onabort = useMemory
}

function start() {
  const request = indexedDB.open('pes-winter-v1', 1)
  request.onupgradeneeded = () => {
    request.result.createObjectStore('products', { keyPath: 'id' })
    request.result.createObjectStore('cart')
  }
  request.onsuccess = () => {
    database = request.result
    database.onversionchange = useMemory
    const catalog = database.transaction('products', 'readwrite').objectStore('products')
    catalog.clear()
    products.forEach((product, position) => catalog.put({ ...product, position }))
    changeCart()
  }
  request.onerror = useMemory
  request.onblocked = useMemory
}

function showCart() {
  cartStatus.textContent = ''
  dialog.showModal()
  dialog.scrollTop = 0
}

bag.addEventListener('click', () => {
  changeCart()
  showCart()
})

for (const button of addButtons) {
  button.disabled = true
  button.addEventListener('click', () => {
    changeCart(button.dataset.id, 'increase')
    showCart()
  })
}

dialog.addEventListener('click', event => {
  if (event.target === dialog || event.target.closest('[data-close]')) {
    dialog.close()
    return
  }
  const button = event.target.closest('[data-action]')
  if (button) changeCart(button.closest('.line').dataset.id, button.dataset.action)
})

function sync() {
  if (database) changeCart()
}

channel?.addEventListener('message', sync)
window.addEventListener('pageshow', event => { if (event.persisted) sync() })
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync() })

try {
  start()
} catch {
  useMemory()
}
