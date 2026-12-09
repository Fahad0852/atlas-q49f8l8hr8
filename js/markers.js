const STAR_PATH = 'M0-9 2.6-6.3 6.4-6.4 6.3-2.6 9 0 6.3 2.6 6.4 6.4 2.6 6.3 0 9-2.6 6.3-6.4 6.4-6.3 2.6-9 0-6.3-2.6-6.4-6.4-2.6-6.3Z';
const STAR_SIZE = 22;
const CLUSTER_SIZE = 32;
const CLUSTER_ZOOM_FLOOR = 1_200;
const selectionOverlays = new WeakMap();

function hasCoordinates(place) {
  return place && place.precision !== 'none' && Number.isFinite(place.lat) && Number.isFinite(place.lon);
}

function placeName(place) {
  return place.precision === 'approx' ? `${place.head} · تقريبي` : place.head;
}

function drawOnCanvas(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.translate(size / 2, size / 2);
  draw(ctx);
  return canvas;
}

function drawStar() {
  return drawOnCanvas(STAR_SIZE, ctx => {
    const path = new Path2D(STAR_PATH);
    ctx.fillStyle = '#0b6b4e';
    ctx.fill(path);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.8;
    ctx.stroke(path);
    ctx.beginPath();
    ctx.arc(0, 0, 2.4, 0, 2 * Math.PI);
    ctx.fillStyle = '#f4d06f';
    ctx.fill();
  });
}

function drawCluster(count) {
  return drawOnCanvas(CLUSTER_SIZE, ctx => {
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, 2 * Math.PI);
    ctx.fillStyle = '#d8b45c';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#0b3a2c';
    ctx.stroke();
    ctx.fillStyle = '#152c23';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(count), 0, 0, 24);
  });
}

function setOverlayPlace(overlay, place, Cesium) {
  if (hasCoordinates(place)) {
    overlay.location = Cesium.Cartographic.fromDegrees(place.lon, place.lat);
    overlay.name.textContent = placeName(place);
  } else {
    overlay.location = undefined;
    overlay.element.hidden = true;
  }
}

function createPlaceList(container, canvas, onPick) {
  const panel = document.createElement('section');
  panel.className = 'place-list';
  panel.setAttribute('aria-label', 'المواضع المتقاربة');
  panel.hidden = true;

  const header = document.createElement('header');
  const title = document.createElement('h2');
  title.textContent = 'المواضع المتقاربة';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'إغلاق';
  header.append(title, close);
  const list = document.createElement('ul');
  panel.append(header, list);
  container.append(panel);

  function hide() {
    if (panel.contains(document.activeElement)) {
      canvas.focus({ preventScroll: true });
    }
    panel.hidden = true;
  }
  close.addEventListener('click', hide);
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') hide();
  });

  return {
    hide,
    show(places) {
      list.replaceChildren();
      for (const place of places.sort((a, b) => a.id - b.id)) {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = placeName(place);
        button.addEventListener('click', () => {
          hide();
          onPick(place);
        });
        item.append(button);
        list.append(item);
      }
      panel.hidden = false;
      list.querySelector('button').focus({ preventScroll: true });
    },
  };
}

export async function addPlaces(viewer, places, onPick) {
  const Cesium = window.Cesium;
  const { scene, camera, container, screenSpaceEventHandler: handler } = viewer;
  const { LEFT_CLICK, LEFT_DOUBLE_CLICK, MOUSE_MOVE } = Cesium.ScreenSpaceEventType;
  const source = new Cesium.CustomDataSource('places');
  const byEntity = new Map();
  // The data URL gives all stars the same texture key in Cesium's atlas.
  const image = drawStar().toDataURL();
  const approxColor = Cesium.Color.WHITE.withAlpha(0.8);
  for (const place of places) {
    if (!hasCoordinates(place)) continue;
    const approx = place.precision === 'approx';
    const entity = source.entities.add({
      id: String(place.id),
      position: Cesium.Cartesian3.fromDegrees(place.lon, place.lat),
      billboard: {
        image,
        width: STAR_SIZE,
        height: STAR_SIZE,
        scale: approx ? 0.84 : 1,
        color: approx ? approxColor : Cesium.Color.WHITE,
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Infinity,
      },
    });
    byEntity.set(entity, place);
  }

  source.clustering.enabled = true;
  source.clustering.pixelRange = 28;
  source.clustering.minimumClusterSize = 3;
  source.clustering.clusterEvent.addEventListener((entities, cluster) => {
    cluster.label.show = false;
    cluster.billboard.show = true;
    cluster.billboard.id = entities;
    cluster.billboard.width = CLUSTER_SIZE;
    cluster.billboard.height = CLUSTER_SIZE;
    cluster.billboard.disableDepthTestDistance = Infinity;
    cluster.billboard.setImage(`atlas-cluster-${entities.length}`, () => drawCluster(entities.length));
  });

  const tooltip = document.createElement('div');
  tooltip.className = 'place-tooltip';
  tooltip.hidden = true;
  const pin = document.createElement('div');
  pin.className = 'place-pin';
  pin.hidden = true;
  const name = document.createElement('span');
  pin.append(name);
  container.append(tooltip, pin);
  const hover = { element: tooltip, name: tooltip };
  const selection = { element: pin, name };
  selectionOverlays.set(viewer, selection);

  const { ellipsoid } = scene.globe;
  const sightline = new Cesium.Ray();
  const world = new Cesium.Cartesian3();
  const windowPosition = new Cesium.Cartesian2();
  scene.postRender.addEventListener(() => {
    if (!hover.location && !selection.location) return;
    Cesium.Cartesian3.clone(camera.positionWC, sightline.origin);
    for (const { element, location } of [hover, selection]) {
      if (!location) continue;
      const groundHeight = scene.globe.getHeight(location) ?? 0;
      location.height = Math.max(0, groundHeight);
      ellipsoid.cartographicToCartesian(location, world);
      Cesium.Cartesian3.subtract(world, sightline.origin, sightline.direction);
      const distance = Cesium.Cartesian3.magnitude(sightline.direction);
      if (distance === 0 || Cesium.Cartesian3.dot(sightline.direction, camera.directionWC) <= 0) {
        element.hidden = true;
        continue;
      }
      Cesium.Cartesian3.divideByScalar(sightline.direction, distance, sightline.direction);
      const hit = Cesium.IntersectionTests.rayEllipsoid(sightline, ellipsoid);
      if (hit?.start > 0 && hit.start < distance - 1) {
        element.hidden = true;
        continue;
      }
      if (groundHeight < 0) {
        location.height = groundHeight;
        ellipsoid.cartographicToCartesian(location, world);
      }
      const pixel = Cesium.SceneTransforms.worldToWindowCoordinates(scene, world, windowPosition);
      element.hidden = !pixel || pixel.x < 0 || pixel.y < 0
        || pixel.x > scene.canvas.clientWidth || pixel.y > scene.canvas.clientHeight;
      if (!element.hidden) {
        element.style.left = `${pixel.x}px`;
        element.style.top = `${pixel.y}px`;
      }
    }
  });

  const chooser = createPlaceList(container, scene.canvas, onPick);
  let hoveredPlace;
  function showHover(place, clickable = false) {
    if (hoveredPlace !== place) {
      hoveredPlace = place;
      setOverlayPlace(hover, place, Cesium);
      scene.requestRender();
    }
    scene.canvas.style.cursor = clickable ? 'pointer' : '';
  }
  scene.canvas.addEventListener('pointerleave', () => showHover());
  camera.moveStart.addEventListener(() => {
    chooser.hide();
    showHover();
  });
  handler.setInputAction(({ endPosition }) => {
    const id = scene.pick(endPosition)?.id;
    const place = byEntity.get(id);
    showHover(place, Boolean(place) || Array.isArray(id));
  }, MOUSE_MOVE);

  handler.removeInputAction(LEFT_DOUBLE_CLICK);
  handler.setInputAction(({ position }) => {
    chooser.hide();
    showHover();
    const picked = scene.pick(position);
    if (Array.isArray(picked?.id)) {
      const target = ellipsoid.cartesianToCartographic(picked.primitive.position);
      const groundHeight = scene.globe.getHeight(target) ?? 0;
      const height = camera.positionCartographic.height - groundHeight;
      if (height <= CLUSTER_ZOOM_FLOOR + 20) {
        chooser.show(picked.id.map(entity => byEntity.get(entity)));
      } else {
        target.height = groundHeight + Math.max(CLUSTER_ZOOM_FLOOR, height / 5);
        camera.flyTo({
          destination: ellipsoid.cartographicToCartesian(target),
          orientation: { heading: 0, pitch: -Math.PI / 2, roll: 0 },
          duration: 0.9,
        });
      }
    } else if (byEntity.has(picked?.id)) {
      // Two overlapping stars can stay separate because a cluster requires three.
      const place = byEntity.get(picked.id);
      const candidates = new Set([place]);
      for (const hit of scene.drillPick(position)) {
        if (byEntity.has(hit.id)) candidates.add(byEntity.get(hit.id));
      }
      if (candidates.size > 1) {
        chooser.show([...candidates]);
      } else {
        onPick(place);
      }
    }
  }, LEFT_CLICK);

  await viewer.dataSources.add(source);
  scene.requestRender();
}

export function selectPlace(viewer, place) {
  const overlay = selectionOverlays.get(viewer);
  if (!overlay) return;
  setOverlayPlace(overlay, place, window.Cesium);
  viewer.scene.requestRender();
}

export function flyToPlace(viewer, place) {
  if (!hasCoordinates(place)) return;
  const Cesium = window.Cesium;
  const { globe } = viewer.scene;
  const target = Cesium.Cartographic.fromDegrees(place.lon, place.lat);
  target.height = globe.getHeight(target) ?? 0;
  const center = globe.ellipsoid.cartographicToCartesian(target);
  // Low enough to see mountains stand up from the plain.
  const pitch = Cesium.Math.toRadians(-45);
  const height = place.precision === 'approx' ? 150_000 : 25_000;
  viewer.camera.flyToBoundingSphere(new Cesium.BoundingSphere(center), {
    offset: new Cesium.HeadingPitchRange(0, pitch, height / Math.sin(-pitch)),
    duration: 2.5,
  });
  viewer.scene.requestRender();
}
