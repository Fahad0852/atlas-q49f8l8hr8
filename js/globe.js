const ESRI_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_CREDIT = 'Esri, Maxar, Earthstar Geographics, and the GIS User Community';
const TILES_HEIGHT = 40_000;

// Relief is hard to read on satellite imagery seen from above: light it with
// an afternoon sun so slopes are shaded. (Exaggerating the terrain is not an
// option: the raised globe would bury Google's 3D tiles, which keep true heights.)
const SUN_HOUR = 15.5;

// Put the sun where it stands at SUN_HOUR local time at this longitude.
export function lightAt(viewer, lon) {
  const Cesium = window.Cesium;
  const utc = ((SUN_HOUR - lon / 15) % 24 + 24) % 24;
  const date = new Date(Date.UTC(2026, 2, 21, 0, 0, 0) + utc * 3_600_000);
  viewer.clock.currentTime = Cesium.JulianDate.fromDate(date);
  viewer.scene.requestRender();
}

async function enableTerrain(viewer) {
  const Cesium = window.Cesium;
  const terrain = Cesium.Terrain.fromWorldTerrain({ requestVertexNormals: true });
  await new Promise((resolve, reject) => {
    terrain.readyEvent.addEventListener(resolve);
    terrain.errorEvent.addEventListener(reject);
  });
  if (viewer.isDestroyed()) return;
  const { scene } = viewer;
  scene.setTerrain(terrain);
  scene.requestRender();
}

async function enableTiles(viewer) {
  const Cesium = window.Cesium;
  const tiles = await Cesium.createGooglePhotorealistic3DTileset(
    { onlyUsingWithGoogleGeocoder: true },
    { show: false, showCreditsOnScreen: true },
  );
  if (viewer.isDestroyed()) {
    tiles.destroy();
    return;
  }

  // Phones (Safari on iOS above all) lose the WebGL context when the tile
  // cache grows past a few hundred megabytes: keep it small and a little coarser.
  if (window.matchMedia('(pointer: coarse)').matches) {
    tiles.cacheBytes = 256 * 1024 * 1024;
    tiles.maximumCacheOverflowBytes = 128 * 1024 * 1024;
    tiles.maximumScreenSpaceError = 24;
  }

  const { scene } = viewer;
  scene.primitives.add(tiles);
  scene.preUpdate.addEventListener(() => {
    const show = scene.camera.positionCartographic.height < TILES_HEIGHT;
    if (tiles.show !== show) {
      tiles.show = show;
      scene.requestRender();
    }
  });
  // requestRenderMode only processes downloaded tiles while frames render.
  scene.postRender.addEventListener(() => {
    if (tiles.show && !tiles.tilesLoaded) scene.requestRender();
  });
  scene.requestRender();
}

export function initGlobe(el, cfg) {
  const Cesium = window.Cesium;
  const viewer = new Cesium.Viewer(el, {
    timeline: false,
    animation: false,
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    baseLayer: false,
    requestRenderMode: true,
    maximumRenderTimeChange: Infinity,
  });
  viewer.imageryLayers.addImageryProvider(new Cesium.UrlTemplateImageryProvider({
    url: ESRI_URL,
    maximumLevel: 19,
    credit: new Cesium.Credit(ESRI_CREDIT, true),
    enablePickFeatures: false,
  }));

  const { scene } = viewer;
  // In requestRenderMode, downloaded globe tiles are only processed while
  // frames render; keep rendering until the view is complete, or the globe can
  // stay black after a flight (seen when opening #p-<id> links).
  scene.postRender.addEventListener(() => {
    if (!scene.globe.tilesLoaded) scene.requestRender();
  });
  scene.skyBox.show = true;
  scene.skyAtmosphere.show = true;
  scene.fog.enabled = true;
  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(45, 28, 9_000_000),
    orientation: { heading: 0, pitch: -Math.PI / 2, roll: 0 },
  });
  scene.requestRender();

  // Light the globe as at mid-afternoon over the first view, then over each
  // place the camera flies to.
  viewer.clock.shouldAnimate = false;
  scene.globe.enableLighting = true;
  scene.globe.dynamicAtmosphereLighting = true;
  lightAt(viewer, 45);
  document.addEventListener('place:selected', event => {
    if (Number.isFinite(event.detail?.lon)) lightAt(viewer, event.detail.lon);
  });

  const token = cfg?.ionToken?.trim();
  if (token) {
    window.Cesium.Ion.defaultAccessToken = token;
    // Each ion resource is optional: the keyless globe stays when one fails.
    enableTerrain(viewer).catch(error => console.warn('Terrain unavailable', error));
    enableTiles(viewer).catch(error => console.warn('3D tiles unavailable', error));
  }
  return viewer;
}
