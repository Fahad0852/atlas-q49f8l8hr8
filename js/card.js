const IMAGERY_EXPORT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export';
const PRECISION = {
  exact: 'دقيق',
  approx: 'تقريبي',
  none: 'لم يُحدَّد موضعه',
};

function element(tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function satellitePhoto(place) {
  const width = place.precision === 'exact' ? 6 : 60;
  const lonRadius = width / (2 * 111.32 * Math.cos(place.lat * Math.PI / 180));
  const latRadius = width * 360 / (2 * 111.32 * 640);
  const bounds = [
    Math.max(-180, place.lon - lonRadius),
    Math.max(-85.05, place.lat - latRadius),
    Math.min(180, place.lon + lonRadius),
    Math.min(85.05, place.lat + latRadius),
  ];
  const url = new URL(IMAGERY_EXPORT);
  url.search = new URLSearchParams({
    bbox: bounds.map(value => value.toFixed(6)).join(','),
    bboxSR: '4326',
    imageSR: '3857',
    size: '640,360',
    format: 'jpg',
    f: 'image',
  }).toString();

  const photo = element('figure', '', 'card-photo');
  const image = element('img');
  image.alt = `صورة فضائية لموضع ${place.head}`;
  image.loading = 'lazy';
  image.width = 640;
  image.height = 360;
  image.addEventListener('error', () => {
    image.hidden = true;
    photo.append(element('p', 'تعذّر تحميل الصورة.'));
  }, { once: true });
  image.src = url.href;
  photo.append(image);
  return photo;
}

// '4/324', '4/325' → 'ج4 ص324–325': the book's volume/page references, as Arabic citations.
export function citations(refs) {
  const groups = [];
  for (const ref of refs) {
    const match = /^(\d+)\/(\d+)$/.exec(String(ref).trim());
    if (!match) continue;
    const vol = Number(match[1]);
    const page = Number(match[2]);
    const last = groups.at(-1);
    if (last && last.vol === vol && page >= last.from && page <= last.to + 1) {
      last.to = Math.max(last.to, page);
    } else {
      groups.push({ vol, from: page, to: page });
    }
  }
  return groups.map(({ vol, from, to }) => `ج${vol} ص${from === to ? from : `${from}–${to}`}`);
}

function section(title) {
  const block = element('section', '', 'card-section');
  block.append(element('h3', title));
  return block;
}

function articleText(article) {
  const body = document.createDocumentFragment();
  for (const paragraph of article.paras) {
    const separator = paragraph.indexOf('%~%');
    if (separator !== -1) {
      const verse = element('p', '', 'card-verse');
      verse.append(
        element('span', paragraph.slice(0, separator).trim()),
        element('span', paragraph.slice(separator + 3).replaceAll('%~%', ' ').trim()),
      );
      body.append(verse);
    } else {
      body.append(element('p', paragraph));
    }
  }
  const pages = article.from === article.to ? article.from : `${article.from}–${article.to}`;
  body.append(element('p', `معجم البلدان، ج${article.vol} ص${pages}، ط. دار صادر`, 'article-reference'));
  return body;
}

function fullArticleButton(place, parent, loadArticle) {
  const button = element('button', 'اقرأ المادة كاملة عند ياقوت', 'card-read');
  const body = element('div', '', 'card-article');
  button.type = 'button';
  button.setAttribute('aria-expanded', 'false');
  body.id = `article-${place.id}`;
  body.hidden = true;
  button.setAttribute('aria-controls', body.id);
  parent.append(button, body);

  let loaded = false;
  let loading = false;
  button.addEventListener('click', async () => {
    body.hidden = !body.hidden;
    button.setAttribute('aria-expanded', String(!body.hidden));
    button.textContent = body.hidden ? 'اقرأ المادة كاملة عند ياقوت' : 'اطوِ المادة الكاملة';
    if (body.hidden || loaded || loading) return;
    loading = true;
    body.textContent = 'جارٍ تحميل المادة…';
    try {
      body.replaceChildren(articleText(await loadArticle(place.id)));
      loaded = true;
    } catch {
      body.textContent = 'تعذّر تحميل المادة. اطوِ المادة ثم أعد فتحها للمحاولة مرة أخرى.';
    } finally {
      loading = false;
    }
  });
}

export function initCard(card) {
  let cards = {};
  let place;
  const articles = new Map();

  function loadArticle(id) {
    if (!articles.has(id)) {
      const request = fetch(`./data/yaqut/${id}.json`).then(response => {
        if (!response.ok) throw new Error(`Article request failed: ${response.status}`);
        return response.json();
      }).catch(error => {
        articles.delete(id);
        throw error;
      });
      articles.set(id, request);
    }
    return articles.get(id);
  }

  function close() {
    place = undefined;
    card.hidden = true;
    card.replaceChildren();
  }

  function render() {
    const content = cards[place.id] ?? {};
    const header = element('header', '', 'card-heading');
    const closeButton = element('button', 'إغلاق', 'card-close');
    closeButton.type = 'button';
    closeButton.addEventListener('click', close);
    const heading = element('h2', place.head);
    heading.id = 'place-heading';
    header.append(closeButton, heading);
    const details = [place.kind, place.country, place.region].filter(Boolean);
    if (details.length) {
      header.append(element('p', details.join(' · '), 'card-location'));
    }
    header.append(element('span', PRECISION[place.precision], 'card-precision'));

    const body = element('div', '', 'card-body');
    if (content.yaqut?.trim() || content.full) {
      const quote = section('قال ياقوت الحموي');
      if (content.yaqut?.trim()) {
        quote.append(element('blockquote', content.yaqut));
      }
      if (content.full) fullArticleButton(place, quote, loadArticle);
      body.append(quote);
    }
    if (content.today?.trim()) {
      const today = section('اليوم');
      const names = element('p', '', 'card-modern-name');
      const terms = [content.modern_name?.trim(), content.latin?.trim()].filter(Boolean);
      for (const term of terms) {
        if (names.childNodes.length) names.append(' · ');
        names.append(element('bdi', term));
      }
      if (terms.length) today.append(names);
      today.append(element('p', content.today));
      body.append(today);
    }
    const people = content.people?.filter(person => person.trim());
    if (people?.length) {
      const related = section('يُنسب إليه');
      const list = element('ul');
      for (const person of people) list.append(element('li', person));
      related.append(list);
      body.append(related);
    }
    if (content.latifa?.trim()) {
      const note = section('لطيفة');
      note.append(element('p', content.latifa));
      body.append(note);
    }

    const footer = element('footer', '', 'card-references');
    footer.append(element('p', `تحديث معجم البلدان، ص ${place.page}`));
    const cited = citations(content.refs ?? []);
    if (cited.length) {
      footer.append(element('p', `معجم البلدان: ${cited.join('، ')}`));
    }
    body.append(footer);

    card.replaceChildren(header);
    if (place.precision !== 'none' && Number.isFinite(place.lat) && Number.isFinite(place.lon)) {
      card.append(satellitePhoto(place));
    }
    card.append(body);
    card.hidden = false;
    card.scrollTop = 0;
  }

  document.addEventListener('place:selected', event => {
    place = event.detail;
    render();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented && !card.hidden) {
      event.preventDefault();
      close();
    }
  });

  return {
    close,
    update(records) {
      cards = records;
      if (place) render();
    },
  };
}
