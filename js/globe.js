const ESRI_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_CREDIT = 'Esri, Maxar, Earthstar Geographics, and the GIS User Community';
const TILES_HEIGHT = 40_000;

async function enableIon(viewer, token) {
  const Cesium = window.Cesium;
  Cesium.Ion.defaultAccessToken = token;

  const terrain = Cesium.Terrain.fromWorldTerrain();
  await new Promise((resolve, reject) => {
    terrain.readyEvent.addEventListener(resolve);
    terrain.errorEvent.addEventListener(reject);
  });
  const tiles = await Cesium.createGooglePhotorealistic3DTileset(
    { onlyUsingWithGoogleGeocoder: true },
    { show: false, showCreditsOnScreen: true },
  );
  if (viewer.isDestroyed()) {
    tiles.destroy();
    return;
  }

  // Keep the ellipsoid and Esri imagery until both optional resources are ready.
  const { scene } = viewer;
  scene.primitives.add(tiles);
  scene.setTerrain(terrain);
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

  const token = cfg?.ionToken?.trim();
  if (token) {
    enableIon(viewer, token).catch(() => {
      // The keyless globe stays available when ion resources cannot load.
    });
  }
  return viewer;
}
