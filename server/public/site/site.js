// Menu du site sur petit écran et apparition douce au défilement (aucun traceur).
document.documentElement.classList.add('js');
document.addEventListener('DOMContentLoaded', () => {
  const bouton = document.querySelector('.menu-bouton');
  const menu = document.getElementById('menu');
  if (bouton && menu) {
    bouton.addEventListener('click', () => {
      const ouvert = menu.classList.toggle('ouvert');
      bouton.setAttribute('aria-expanded', String(ouvert));
    });
  }
  const elements = document.querySelectorAll('.apparait');
  if (!('IntersectionObserver' in window)) {
    elements.forEach((el) => el.classList.add('vu'));
    return;
  }
  const obs = new IntersectionObserver(
    (entrees) => {
      for (const e of entrees) {
        if (e.isIntersecting) {
          e.target.classList.add('vu');
          obs.unobserve(e.target);
        }
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  );
  elements.forEach((el) => obs.observe(el));
});
