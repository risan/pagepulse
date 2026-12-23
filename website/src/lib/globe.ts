import { geoGraticule10, geoInterpolate, geoOrthographic, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import atlas from 'world-atlas/countries-110m.json';
import { moving } from './motion';

const world = atlas as unknown as Topology<{ countries: GeometryCollection; land: GeometryCollection }>;
const land = feature(world, world.objects.land);
const borders = mesh(world, world.objects.countries, (a, b) => a !== b);
const shapes = new Map(
  feature(world, world.objects.countries).features.map((country) => [String(country.id), country]),
);

const canvas = document.querySelector<HTMLCanvasElement>('#globe')!;
const draw = canvas.getContext('2d')!;
const place = document.querySelector<HTMLElement>('#place')!;
const list = document.querySelector<HTMLElement>('#countries')!;
const rows = [...list.querySelectorAll('button')];
const places = rows.map((row) => ({
  id: row.dataset.id!,
  at: row.dataset.at!.split(',').map(Number) as [number, number],
}));

let center: [number, number] = places[0].at;
let chosen = 0;
let started = false;

function paint() {
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!width) {
    return;
  }

  const scale = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
  }

  draw.setTransform(scale, 0, 0, scale, 0, 0);
  draw.clearRect(0, 0, width, height);
  const projection = geoOrthographic()
    .rotate([-center[0], -center[1] * 0.7])
    .fitExtent(
      [
        [2, 2],
        [width - 2, height - 2],
      ],
      { type: 'Sphere' },
    );
  const path = geoPath(projection, draw);
  const shape = (what: GeoPermissibleObjects, fill: string, stroke = '') => {
    draw.beginPath();
    path(what);
    if (fill) {
      draw.fillStyle = fill;
      draw.fill();
    }
    if (stroke) {
      draw.strokeStyle = stroke;
      draw.stroke();
    }
  };
  draw.lineWidth = 0.8;
  shape({ type: 'Sphere' }, '#f1f6fd', '#c9d8ec');
  shape(geoGraticule10(), '', '#e3ecf7');
  shape(land, '#d7deea');
  places.forEach(({ id }, at) => shape(shapes.get(id)!, at === 0 ? '#7fa6d8' : '#a9c6ea'));
  shape(shapes.get(places[chosen].id)!, '#2f5f9f');
  shape(borders, '', '#ffffff');
}

function turnTo(index: number) {
  const from = center;
  const way = geoInterpolate(from, places[index].at);
  const start = performance.now();
  chosen = index;
  rows.forEach((row, at) => row.setAttribute('aria-pressed', String(at === index)));
  const { name, views } = rows[index].dataset;
  place.replaceChildren(Object.assign(document.createElement('b'), { textContent: name }), ` · ${views} views`);
  canvas.setAttribute('aria-label', `Globe, turned to ${name}`);
  const frame = (now: number) => {
    const part = moving() ? Math.min((now - start) / 1300, 1) : 1;
    center = way(part < 0.5 ? 4 * part ** 3 : 1 - (-2 * part + 2) ** 3 / 2);
    paint();
    if (part < 1) {
      requestAnimationFrame(frame);
    }
  };
  requestAnimationFrame(frame);
}

export function startGlobe() {
  if (started) {
    return;
  }

  started = true;
  turnTo(0);
  new ResizeObserver(paint).observe(canvas);
  rows.forEach((row, at) => {
    row.disabled = false;
    const choose = () => {
      if (at !== chosen) {
        turnTo(at);
      }
    };
    row.addEventListener('pointerenter', choose);
    row.addEventListener('click', choose);
  });
  setInterval(() => {
    const view = canvas.closest('.view')!;
    if (moving() && view.matches('.on') && view.closest('.seen') && !view.matches(':hover, :focus-within')) {
      // A phone shows only the first countries.
      turnTo((chosen + 1) % rows.filter((row) => row.offsetParent).length);
    }
  }, 2300);
}
