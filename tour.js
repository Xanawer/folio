const select = (selector) => document.querySelector(selector)
const sections = [...document.querySelectorAll('section')]
const chapters = [...document.querySelectorAll('.chapters button')]
const dialog = select('dialog')
const book = select('.book')
const plate = select('figure')
const paper = select('article')
const motion = matchMedia('(prefers-reduced-motion: reduce)')
// The stylesheet sets a single page at this width and below.
const narrow = matchMedia('(max-width: 800px)')
const faces = [[5], [1, 9], [1, 5, 9], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9]]
let current = 0
let path = 'stairs'
let roll
let bookmark

// One sheet turns through 180 degrees around the spine, as in the reader. It
// is cut into vertical strips that hinge on each other, so the outer edge
// peels up first and the sheet unrolls as it lands. Each frame is a plain
// transform or opacity, which the compositor runs without the main thread.
const TURN = 600
const SAMPLES = 26
const CURL = 54
const radians = Math.PI / 180
const clamp = (value, low, high) => Math.min(high, Math.max(low, value))
const sine = (angle) => Math.sin(angle * radians)
const fixed = (value) => +value.toFixed(3)
// The free edge crosses the spread at an eased pace, as if drawn by a finger.
function sweep(time) {
  const lift = time ** 2
  const land = (1 - time) ** 3
  return (Math.acos(1 - (2 * lift) / (lift + land)) / radians) * (1 + CURL / 180)
}
let settle = () => {}

// A leaf copied at its exact size. Copies are inert, so they carry no ids.
// The hidden pages stay, since they hold the book at the height of its longest.
function copy(leaf) {
  const twin = leaf.cloneNode(true)
  const box = leaf.getBoundingClientRect()
  twin.style.cssText = 'margin:0;width:' + box.width + 'px;height:' + box.height + 'px'
  twin.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'))
  twin.querySelectorAll('img').forEach((image) => (image.decoding = 'sync'))
  return twin
}

function turn(backwards, update) {
  settle()
  if (motion.matches || !book.animate) return update()

  // On a narrow screen the whole card is a single page with no facing leaf.
  const wide = !narrow.matches
  const leaf = wide ? paper : book
  const oldPage = copy(leaf)
  const oldPlate = wide ? copy(plate) : null
  update()
  const newFace = backwards ? copy(leaf) : wide ? copy(plate) : null

  // Forwards, the old text page lifts off the right and its reverse, the
  // picture, lands on the left. Backwards is the mirror image.
  const side = backwards ? -1 : 1
  const front = backwards ? oldPlate : oldPage
  const back = newFace
  const rest = backwards ? oldPage : oldPlate
  const frame = book.getBoundingClientRect()
  const sheet = leaf.getBoundingClientRect()
  const width = sheet.width
  const spine = sheet.left - frame.left
  const count = wide ? 6 : 4
  const step = Math.ceil(width / count)
  const depth = Math.max(2400, width * 7)

  const layer = document.createElement('div')
  layer.inert = true
  layer.setAttribute('aria-hidden', 'true')
  layer.className = 'turn-layer'
  layer.style.cssText = '--top:' + (sheet.top - frame.top) + 'px;--height:' + sheet.height + 'px'
  if (!wide) layer.style.clipPath = 'inset(-50vh -50vw -50vh ' + spine + 'px)'
  function mount(twin, left) {
    const box = document.createElement('div')
    box.className = 'turn-stage'
    box.style.cssText = 'width:' + width + 'px;left:' + -left + 'px'
    box.append(twin)
    return box
  }
  if (rest) {
    const under = document.createElement('div')
    under.className = 'turn-rest'
    under.style.cssText = 'left:' + (backwards ? spine : spine - width) + 'px;width:' + width + 'px'
    under.append(mount(rest, 0))
    layer.append(under)
  }

  // On a single page only the part of the turn that crosses it is in view.
  const from = wide || !backwards ? 0 : 62
  const until = wide || backwards ? 180 + CURL : 108 + CURL
  const times = []
  for (let i = 0; i <= SAMPLES; i++) {
    const time = i / SAMPLES
    if (sweep(time) >= from - 1e-6 && sweep(time) <= until + 1e-6) times.push(time)
  }
  const start = times[0]
  const span = times[times.length - 1] - start
  const frames = times.map((time) => {
    const angles = Array.from({ length: count }, (_, i) =>
      clamp(sweep(time) - (CURL * (count - 1 - i)) / (count - 1), 0, 180),
    )
    // Where the sheet reaches furthest over each page, and how high it is there.
    let across = 0
    let height = 0
    const out = { x: 0, lift: 0 }
    const over = { x: 0, lift: 0 }
    // Positive while the viewer still sees the front of a strip.
    const facing = angles.map((angle, i) => {
      const front = across * sine(angle) + (depth - height) * Math.cos(angle * radians)
      const length = i < count - 1 ? step : width - step * (count - 1)
      across += length * Math.cos(angle * radians)
      height += length * sine(angle)
      const seen = (across * depth) / (depth - height)
      if (seen > out.x) Object.assign(out, { x: seen, lift: height })
      if (seen < over.x) Object.assign(over, { x: seen, lift: height })
      return front
    })
    return { at: (time - start) / span, angles, out, over, facing }
  })
  const options = { duration: TURN * span, fill: 'both', easing: 'linear' }
  const animations = []
  // Keyframes are listed by property, which the browser reads about twice
  // as fast as one object per frame.
  const run = (node, keyframes) => animations.push(node.animate(keyframes, options))
  const animate = (node, keyframe) => {
    const keyframes = {}
    for (const frame of frames)
      for (const [property, value] of Object.entries(keyframe(frame))) (keyframes[property] ||= []).push(value)
    run(node, { ...keyframes, offset: frames.map((frame) => frame.at) })
  }

  for (let i = 0; i < count; i++) {
    const length = i < count - 1 ? step : width - step * (count - 1)
    const begin = step * i
    // One spare pixel tucks under the next strip so no seam shows at a hinge.
    const size = length + 1
    const pose = (angles) => {
      let transform = 'perspective(' + fixed(depth) + 'px)'
      for (let joint = 0; joint <= i; joint++) {
        if (joint) transform += ' translateX(' + side * step + 'px)'
        transform += ' rotateY(' + fixed(-side * (angles[joint] - (joint ? angles[joint - 1] : 0))) + 'deg)'
      }
      return transform
    }
    const flip =
      ' translateX(' + (side * length) / 2 + 'px) rotateY(180deg) translateX(' + (-side * length) / 2 + 'px)'
    // The moment the strip stands edge-on to the viewer and its faces swap.
    // Both faces are drawn from the first frame, so nothing new has to be
    // painted in the middle of the turn.
    const turned = frames.findIndex((frame) => frame.facing[i] <= 0)
    const before = frames[turned - 1]
    const swap =
      turned < 0
        ? 1
        : turned === 0
          ? 0
          : before.at +
            ((frames[turned].at - before.at) * before.facing[i]) /
              (before.facing[i] - frames[turned].facing[i])
    for (const reverse of [false, true]) {
      const face = reverse ? back : front
      const strip = document.createElement('div')
      strip.className = 'turn-strip'
      strip.style.cssText =
        'z-index:' +
        (4 + i) +
        ';width:' +
        size +
        'px;left:' +
        (side > 0 ? spine : spine - size) +
        'px;transform-origin:' +
        (side > 0 ? '0' : '100%') +
        ' calc(var(--bleed) + var(--height) / 2)'
      if (face) {
        // The part of the page this strip carries, measured from the left of its leaf.
        const offset = reverse
          ? side > 0
            ? width - begin - length
            : begin + length - size
          : side > 0
            ? begin
            : width - begin - size
        strip.append(mount(face.cloneNode(true), offset))
      } else strip.classList.add('blank')
      layer.append(strip)
      animate(strip, (frame) => ({ transform: pose(frame.angles) + (reverse ? flip : '') }))
      run(
        strip,
        { offset: [0, swap, swap, 1], opacity: reverse ? [0, 0, 0.999, 0.999] : [0.999, 0.999, 0, 0] },
      )
      // Light falls from the upper left, so faces turned away from it darken
      // more. Two opposed gradients blend each strip into its neighbours.
      const dim = reverse === side > 0 ? 1 : 0.62
      for (const outer of [false, true]) {
        const shade = document.createElement('div')
        shade.className = 'page-shade ' + (outer === (reverse === side > 0) ? 'from-left' : 'from-right')
        strip.append(shade)
        const other = clamp(outer ? i + 1 : i - 1, 0, count - 1)
        animate(shade, (frame) => ({
          opacity: fixed((dim * (sine(frame.angles[i]) ** 2 + sine(frame.angles[other]) ** 2)) / 2),
        }))
      }
    }
  }
  // The raised sheet darkens the paper beside it: one shadow trails it off
  // the old page and another runs ahead of it onto the new.
  for (const ahead of [false, true]) {
    if (!wide && ahead !== backwards) continue
    const shadow = document.createElement('div')
    shadow.className = 'page-cast'
    shadow.style.cssText = 'left:' + spine + 'px;width:' + width * 0.3 + 'px'
    layer.append(shadow)
    animate(shadow, (frame) => {
      const edge = ahead ? frame.over : frame.out
      const raised = clamp(edge.lift / (width * 0.45), 0, 1)
      return {
        transform:
          'translateX(' +
          fixed(side * edge.x) +
          'px) scaleX(' +
          fixed((ahead ? -side : side) * (0.25 + 0.75 * raised)) +
          ')',
        opacity: fixed(raised ** 0.7 * (ahead ? 0.8 : 1)),
      }
    })
  }
  book.append(layer)

  const done = () => {
    animations.forEach((animation) => animation.cancel())
    layer.remove()
    settle = () => {}
  }
  settle = done
  animations[0].onfinish = () => {
    if (settle === done) done()
  }
}
motion.addEventListener('change', () => settle())
// Only a change in the size of the book itself stops a turn, not the address
// bar of a phone sliding away.
new ResizeObserver(() => settle()).observe(book)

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

function show(index) {
  current = index
  sections.forEach((section, i) => {
    section.hidden = i !== index
    if (i === index) chapters[i].setAttribute('aria-current', 'page')
    else chapters[i].removeAttribute('aria-current')
  })
  select('.folio').textContent = ['i', 'ii', 'iii', 'iv'][index]
  render()
}
// `before` changes the story state at the moment the page is swapped.
function go(index, before) {
  if (!sections[index]) return
  if (index === current) {
    before?.()
    return render()
  }
  turn(index < current, () => {
    before?.()
    show(index)
  })
  sections[index].querySelector('h1,h2').focus({ preventScroll: true })
  // On a short screen the new heading may sit above the fold.
  const top = book.getBoundingClientRect().top
  if (top < 0) scrollBy(0, top - 12)
}
document.querySelectorAll('[data-go]').forEach(
  (button) =>
    (button.onclick = () =>
      go(+button.dataset.go, () => {
        if (button.classList.contains('next') && button.dataset.go === '0') {
          path = 'stairs'
          roll = bookmark = undefined
        }
      })),
)
document.querySelectorAll('[data-path]').forEach(
  (button) =>
    (button.onclick = () =>
      go(2, () => {
        path = button.dataset.path
        roll = undefined
      })),
)
select('#roll').onclick = () => {
  roll = Array.from({ length: 2 }, () => Math.floor(Math.random() * 6) + 1)
  render()
  draw(roll, true)
}
select('#mark').onclick = () => {
  if (bookmark) {
    const saved = bookmark
    go(2, () => ({ path, roll } = saved))
    return
  }
  bookmark = { path, roll }
  render()
}
select('#about').onclick = () => dialog.showModal()
// A click on the dimmed page behind the note closes it, but only one that
// starts there too, so selecting text in the note never closes it.
const outside = (event) => {
  const box = dialog.getBoundingClientRect()
  return (
    event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
  )
}
let pressed = false
dialog.onpointerdown = (event) => (pressed = outside(event))
dialog.onclick = (event) => {
  if (pressed && outside(event)) dialog.close()
  pressed = false
}
document.addEventListener('keydown', (event) => {
  if (dialog.open || event.altKey || event.metaKey || event.ctrlKey) return
  if (event.key === 'ArrowRight') go(current + 1)
  if (event.key === 'ArrowLeft') go(current - 1)
})
// Fill every page at once, so the book is its full height from the start.
render()
