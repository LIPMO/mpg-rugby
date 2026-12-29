/** Liens du site ouverts dans l'appli Android : https://…/jouer/rejoindre?code=ABC123 → /rejoindre?code=ABC123 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  const site = path.match(/^https?:\/\/[^/?#]+(.*)$/i);
  if (!site) return path;
  const rest = site[1].replace(/^\/jouer(?=[/?#]|$)/, '').replace(/^\/jouer(?=[/?#]|$)/, '/parties');
  return rest.startsWith('/') ? rest : `/${rest}`;
}
