const select = (selector) => document.querySelector(selector)
const sections = [...document.querySelectorAll('section')]
const chapters = [...document.querySelectorAll('.chapters button')]
const dialog = select('dialog')
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const faces = [[5], [1, 9], [1, 5, 9], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9]]
let current = 0
let path = 'stairs'
let roll
let bookmark

function draw(values, animate) {
  document.querySelectorAll('#dice span').forEach((die, i) => {
    die.replaceChildren()
    for (const point of faces[values[i] - 1]) {
      const pip = document.createElement('i')
      pip.style.gridArea = Math.ceil(point / 3) + ' / ' + (((point - 1) % 3) + 1)
      die.append(pip)
    }
    if (animate && !motion.matches)
      die.animate(
        [
          { transform: 'translateY(0) rotate(0)' },
          { transform: 'translateY(-18px) rotate(145deg)', offset: 0.41 },
          { transform: 'translateY(0) rotate(355deg)', offset: 0.8 },
          { transform: 'translateY(0) rotate(360deg)' },
        ],
        { duration: 380 + i * 73, easing: 'ease-out' },
      )
  })
}

function render() {
  const stairs = path === 'stairs'
  const total = roll && roll[0] + roll[1]
  select('#challenge').textContent =
    (stairs ? '§ 12 · Will the stairs hold?' : '§ 38 · Can you beat the rising tide?') +
    ' Roll 8 or less on two dice to pass.'
  draw(roll || [3, 5], false)
  select('#result').textContent = roll
    ? roll.join(' + ') + ' = ' + total + (total <= 8 ? ' · Lucky!' : ' · Unlucky!')
    : 'Folio adds the dice and checks your score.'
  select('#snapshot').textContent =
    (stairs ? '§ 12 · The stairs' : '§ 38 · The cove') + (roll ? ' · Rolled ' + total : ' · No roll yet')
  select('.ribbon').classList.toggle('marked', !!bookmark)
  select('#saved').textContent = bookmark
    ? 'Bookmark saved for this visit.'
    : 'Tour bookmarks last until you reload.'
  select('#mark').textContent = bookmark ? 'Restore bookmark' : 'Bookmark this page'
}

function go(index) {
  if (!sections[index]) return
  current = index
  sections.forEach((section, i) => {
    section.hidden = i !== index
    if (i === index) chapters[i].setAttribute('aria-current', 'page')
    else chapters[i].removeAttribute('aria-current')
  })
  select('.folio').textContent = ['i', 'ii', 'iii', 'iv'][index]
  render()
  sections[index].querySelector('h1,h2').focus({ preventScroll: true })
}
document.querySelectorAll('[data-go]').forEach(
  (button) =>
    (button.onclick = () => {
      if (button.classList.contains('next') && button.dataset.go === '0') {
        path = 'stairs'
        roll = bookmark = undefined
      }
      go(+button.dataset.go)
    }),
)
document.querySelectorAll('[data-path]').forEach(
  (button) =>
    (button.onclick = () => {
      path = button.dataset.path
      roll = undefined
      go(2)
    }),
)
select('#roll').onclick = () => {
  roll = Array.from({ length: 2 }, () => Math.floor(Math.random() * 6) + 1)
  render()
  draw(roll, true)
}
select('#mark').onclick = () => {
  if (bookmark) {
    ;({ path, roll } = bookmark)
    go(2)
    return
  }
  bookmark = { path, roll }
  render()
}
select('#about').onclick = () => dialog.showModal()
document.addEventListener('keydown', (event) => {
  if (dialog.open || event.altKey || event.metaKey || event.ctrlKey) return
  if (event.key === 'ArrowRight') go(current + 1)
  if (event.key === 'ArrowLeft') go(current - 1)
})
