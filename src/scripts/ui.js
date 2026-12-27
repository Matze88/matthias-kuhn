const $ = (selector, parent = document) => parent.querySelector(selector);
const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];
const motion = matchMedia('(prefers-reduced-motion:no-preference)');
const revealObserver =
  'IntersectionObserver' in window
    ? new IntersectionObserver(
        (entries) => {
          entries.forEach((e) => {
            if (e.isIntersecting) {
              e.target.classList.add('in');
              revealObserver.unobserve(e.target);
            }
          });
        },
        { rootMargin: '0px 0px -3% 0px' },
      )
    : null;
function watch(parent = document) {
  $$('[data-reveal]:not(.in)', parent).forEach((el) => {
    if (revealObserver) revealObserver.observe(el);
  });
}
function appear(el) {
  if (motion.matches)
    el.animate(
      [
        { opacity: 0.4, transform: 'translateY(7px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 420, easing: 'cubic-bezier(.2,.76,.22,1)' },
    );
}
function swipe(el, cb) {
  let origin;
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' && !e.target.closest('button,a'))
      origin = [e.pointerId, e.clientX, e.clientY];
  });
  el.addEventListener('pointercancel', () => (origin = null));
  el.addEventListener('pointerup', (e) => {
    if (origin?.[0] !== e.pointerId) return;
    const x = e.clientX - origin[1],
      y = e.clientY - origin[2];
    origin = null;
    if (Math.abs(x) > 42 && Math.abs(x) > Math.abs(y) * 1.3) cb(x < 0 ? 1 : -1);
  });
}

export { $, $$, motion, watch, appear, swipe };
