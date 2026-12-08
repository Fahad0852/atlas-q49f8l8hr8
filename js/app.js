import config from '../config.js';
import { initGlobe } from './globe.js';
import { addPlaces, flyToPlace, selectPlace } from './markers.js';
import { initCard } from './card.js';
import { initSearch } from './search.js';
import { initBook } from './flip.js';

async function start() {
  const status = document.getElementById('status');
  try {
    if (!window.Cesium) {
      throw new Error('Cesium failed to load');
    }
    const response = await fetch('./data/places.json');
    if (!response.ok) {
      throw new Error(`Places request failed: ${response.status}`);
    }
    const places = await response.json();
    const byId = new Map(places.map(place => [String(place.id), place]));
    const viewer = initGlobe(document.getElementById('globe'), config);

    function select(id) {
      const place = byId.get(String(id));
      if (!place) return;

      selectPlace(viewer, place);
      if (place.precision === 'none') {
        viewer.camera.cancelFlight();
      } else {
        flyToPlace(viewer, place);
      }
      const hash = `#p-${place.id}`;
      if (window.location.hash !== hash) {
        window.history.replaceState(null, '', hash);
      }
      document.dispatchEvent(new CustomEvent('place:selected', { detail: place }));
    }

    function selectFromHash() {
      const match = /^#p-(\d+)$/.exec(window.location.hash);
      if (match && byId.has(match[1])) {
        select(match[1]);
      } else {
        selectPlace(viewer);
        card.close();
      }
    }

    await addPlaces(viewer, places, place => select(place.id));
    const card = initCard(document.getElementById('card'));
    const updateSearch = initSearch(document.getElementById('search'), places, select);
    initBook(document.getElementById('flip'), document.getElementById('rail'), places, select);
    window.atlas = { viewer, places, select };
    window.addEventListener('hashchange', selectFromHash);
    selectFromHash();
    status.hidden = true;

    try {
      const cardsResponse = await fetch('./data/cards.json');
      if (!cardsResponse.ok) {
        throw new Error(`Cards request failed: ${cardsResponse.status}`);
      }
      const cards = await cardsResponse.json();
      card.update(cards);
      updateSearch(cards);
    } catch (error) {
      console.warn(error);
    }
  } catch (error) {
    status.textContent = 'تعذّر تحميل الأطلس. تحقّق من الاتصال بالإنترنت ثم أعد تحميل الصفحة.';
    console.error(error);
  }
}

start();
