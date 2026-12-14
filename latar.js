const heroVideo = document.getElementById('hero-video');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function playHero() {
  if (!heroVideo.hasAttribute('src')) heroVideo.src = heroVideo.dataset.src;
  heroVideo.play().catch(() => {
    heroVideo.classList.remove('is-visible');
  });
}

heroVideo.addEventListener('playing', () => {
  heroVideo.classList.add('is-visible');
});
heroVideo.addEventListener('error', () => {
  heroVideo.classList.remove('is-visible');
});
reduceMotion.addEventListener('change', event => {
  if (event.matches) {
    heroVideo.pause();
    heroVideo.classList.remove('is-visible');
  } else if (!navigator.connection?.saveData) {
    playHero();
  }
});
if (!reduceMotion.matches && !navigator.connection?.saveData) playHero();
