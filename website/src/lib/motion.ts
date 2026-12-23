/** One switch for everything that moves by itself: the visitor's system setting, and the pause button. */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const listeners: ((on: boolean) => void)[] = [];
let on = !calm.matches;

function change(value: boolean) {
  on = value;
  document.documentElement.toggleAttribute('data-still', !on);
  listeners.forEach((listener) => listener(on));
}

calm.addEventListener('change', () => change(!calm.matches));
document.documentElement.toggleAttribute('data-still', !on);

export const moving = () => on;
export const toggleMotion = () => change(!on);

export function onMotion(listener: (on: boolean) => void) {
  listeners.push(listener);
  listener(on);
}

/** Calls back each time the element comes into view or leaves it. */
export function onView(element: Element, listener: (visible: boolean) => void, threshold = 0.25) {
  new IntersectionObserver(([entry]) => listener(entry.isIntersecting), { threshold }).observe(element);
}
