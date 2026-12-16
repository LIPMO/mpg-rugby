// Menu du site sur petit écran (seul script du site, aucun traceur).
document.addEventListener('DOMContentLoaded', () => {
  const bouton = document.querySelector('.menu-bouton');
  const menu = document.getElementById('menu');
  if (!bouton || !menu) return;
  bouton.addEventListener('click', () => {
    const ouvert = menu.classList.toggle('ouvert');
    bouton.setAttribute('aria-expanded', String(ouvert));
  });
});
