/** One switch for everything that moves by itself: the visitor's system setting, and the pause button. */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const listeners: ((on: boolean) => void)[] = [];
let on = !calm.matches;
let chosen = false;

function change(value: boolean) {
  on = value;
  document.documentElement.toggleAttribute('data-still', !on);
  if (!on) {
    document.getAnimations().forEach((animation) => animation.cancel());
  }

  listeners.forEach((listener) => listener(on));
}

calm.addEventListener('change', () => {
  if (!chosen) {
    change(!calm.matches);
  }
});
document.documentElement.toggleAttribute('data-still', !on);

export const moving = () => on;
export function toggleMotion() {
  chosen = true;
  // The styles hold everything still for people with reduced motion, until they press play.
  document.documentElement.toggleAttribute('data-play', !on);
  change(!on);
}

export function onMotion(listener: (on: boolean) => void) {
  listeners.push(listener);
  listener(on);
}

/** Calls back each time the element comes into view or leaves it. */
export function onView(element: Element, listener: (visible: boolean) => void, threshold = 0.25) {
  const observer = new IntersectionObserver(
    (entries) => {
      const { isIntersecting, intersectionRatio } = entries[entries.length - 1];
      listener(isIntersecting && intersectionRatio >= threshold);
    },
    { threshold },
  );
  observer.observe(element);
}
