const LETTERS = 'ا ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن و ه ي'.split(' ');
const PAGE_INTERVAL = 8_000;

function button(label) {
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = label;
  return control;
}

export function initBook(flip, rail, places, select) {
  const previous = button('السابق');
  const next = button('التالي');
  const play = button('تشغيل');
  const progress = document.createElement('div');
  progress.className = 'flip-progress';
  progress.setAttribute('aria-live', 'polite');
  const page = document.createElement('strong');
  const count = document.createElement('small');
  progress.append(page, count);
  flip.append(previous, progress, next, play);

  const positions = new Map();
  const first = new Map();
  const letters = new Map();
  for (const [index, place] of places.entries()) {
    positions.set(place.id, index);
    if (!first.has(place.letter)) first.set(place.letter, place.id);
  }
  for (const letter of LETTERS) {
    const control = button(letter);
    const entry = first.get(letter);
    control.disabled = entry === undefined;
    control.addEventListener('click', () => select(entry));
    letters.set(letter, control);
    rail.append(control);
  }

  let current = -1;
  let timer;
  let currentLetter;

  function stop() {
    if (timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
      play.textContent = 'تشغيل';
    }
  }

  function update() {
    const place = places[current];
    previous.disabled = current <= 0;
    next.disabled = play.disabled = current >= places.length - 1;
    page.textContent = `ص ${place?.page ?? '—'}`;
    count.textContent = `${current + 1} من ${places.length}`;
    if (next.disabled) stop();

    const letter = place?.letter;
    if (currentLetter !== letter) {
      letters.get(currentLetter)?.removeAttribute('aria-current');
      const control = letters.get(letter);
      control?.setAttribute('aria-current', 'true');
      control?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      currentLetter = letter;
    }
  }

  function turn(offset) {
    const target = places[current + offset];
    if (target) select(target.id);
  }

  previous.addEventListener('click', () => turn(-1));
  next.addEventListener('click', () => turn(1));
  play.addEventListener('click', () => {
    if (timer === undefined) {
      timer = setInterval(() => turn(1), PAGE_INTERVAL);
      play.textContent = 'إيقاف مؤقت';
    } else {
      stop();
    }
  });

  function stopOnInteraction(event) {
    // Let the play button handle its own pointer or keyboard activation.
    if (play.contains(event.target)
        && (event.type === 'pointerdown' || event.type === 'click'
          || event.key === 'Enter' || event.key === ' ')) {
      return;
    }
    stop();
  }
  for (const type of ['pointerdown', 'click', 'keydown', 'wheel', 'input']) {
    document.addEventListener(type, stopOnInteraction, { capture: true, passive: true });
  }
  window.addEventListener('hashchange', stop);
  document.addEventListener('visibilitychange', stop);
  document.addEventListener('place:selected', event => {
    current = positions.get(event.detail.id);
    update();
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
        || event.target.closest?.('input, textarea, select, [contenteditable]')) {
      return;
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      turn(event.key === 'ArrowLeft' ? 1 : -1);
    }
  });

  update();
}
