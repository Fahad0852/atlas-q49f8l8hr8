const RESULT_LIMIT = 30;

function normalize(text) {
  return (text ?? '').toLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىئ]/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .normalize('NFD')
    .replace(/[\p{M}ـ]/gu, '')
    .trim()
    .replace(/\s+/g, ' ');
}

// Drops the article from each word: «المدينه المنوره» → «مدينه منوره».
function bare(text) {
  return text.split(' ').map(word => (word.startsWith('ال') && word.length > 3 ? word.slice(2) : word)).join(' ');
}

// Names weigh more than descriptions: the headword, then today's name, then the Latin name.
function indexPlaces(places, cards = {}) {
  return places.map(place => {
    const card = cards[place.id];
    const names = [];
    for (const [value, weight] of [[place.plain, 6], [place.head, 6], [card?.modern_name, 4], [card?.latin, 3]]) {
      const field = normalize(value);
      if (field) names.push([field, bare(field), weight]);
    }
    const where = [place.country, place.region].map(normalize).filter(Boolean).map(bare);
    return { place, names, where };
  });
}

function closeness(field, query) {
  if (field === query) return 100;
  if (field.startsWith(query)) return 80;
  if (field.split(' ').some(word => word.startsWith(query))) return 60;
  if (field.includes(query)) return 40;
  return 0;
}

// Ranks whole-name matches first, then name prefixes, then names containing the
// query; a place merely located in the country or region asked for comes last.
function findPlaces(index, query) {
  const plain = bare(query);
  const scored = [];
  for (const { place, names, where } of index) {
    let best = 0;
    for (const [field, fieldBare, weight] of names) {
      const score = Math.max(closeness(field, query), closeness(fieldBare, plain) - 5);
      if (score) best = Math.max(best, score + weight);
    }
    if (!best && where.includes(plain)) best = 30;
    if (best) scored.push([best, place]);
  }
  scored.sort((a, b) => b[0] - a[0] || a[1].id - b[1].id);
  return scored.slice(0, RESULT_LIMIT).map(([, place]) => place);
}

export function initSearch(input, places, select) {
  const search = input.parentElement;
  const popup = document.getElementById('search-popup');
  const list = document.getElementById('search-results');
  const empty = document.getElementById('search-empty');
  let index = indexPlaces(places);
  let results = [];
  let active = -1;

  function close() {
    popup.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }

  function choose(place) {
    input.value = place.head;
    close();
    input.blur();
    select(place.id);
  }

  function render() {
    const query = normalize(input.value);
    if (!query) {
      close();
      return;
    }

    results = findPlaces(index, query);
    list.replaceChildren();
    active = -1;
    input.removeAttribute('aria-activedescendant');
    for (const place of results) {
      const item = document.createElement('li');
      item.id = `search-result-${place.id}`;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', 'false');
      const name = document.createElement('strong');
      name.textContent = place.head;
      const details = document.createElement('span');
      details.textContent = [place.country, `ص ${place.page}`].filter(Boolean).join(' · ');
      item.append(name, details);
      item.addEventListener('click', () => choose(place));
      list.append(item);
    }
    empty.hidden = results.length > 0;
    popup.hidden = false;
    popup.scrollTop = 0;
    input.setAttribute('aria-expanded', 'true');
  }

  input.addEventListener('input', render);
  input.addEventListener('focus', render);
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && !popup.hidden) {
      event.preventDefault();
      close();
    }
    if (event.key === 'Enter' && !popup.hidden && results.length) {
      event.preventDefault();
      choose(results[Math.max(active, 0)]);
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (popup.hidden) render();
      if (popup.hidden || !results.length) return;
      event.preventDefault();
      list.children[active]?.setAttribute('aria-selected', 'false');
      if (event.key === 'ArrowDown') {
        active = (active + 1) % results.length;
      } else {
        active = active < 0 ? results.length - 1 : (active - 1 + results.length) % results.length;
      }
      const item = list.children[active];
      item.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', item.id);
      item.scrollIntoView({ block: 'nearest' });
    }
  });

  function closeOutside(event) {
    if (!search.contains(event.target)) close();
  }
  document.addEventListener('pointerdown', closeOutside);
  document.addEventListener('focusin', closeOutside);
  input.disabled = false;

  return cards => {
    index = indexPlaces(places, cards);
    if (!popup.hidden) render();
  };
}
