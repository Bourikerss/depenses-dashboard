/* Stockage local (localStorage) — rien ne quitte le navigateur.
 * Fichiers importés, recatégorisations manuelles et réglages. */
window.Stockage = (() => {
  const P = 'depdash.';
  const CLES = ['fichiers', 'manuel', 'reglages', 'ui'];

  function lire(cle, defaut) {
    try {
      const v = localStorage.getItem(P + cle);
      return v == null ? defaut : JSON.parse(v);
    } catch { return defaut; }
  }
  function ecrire(cle, val) {
    try { localStorage.setItem(P + cle, JSON.stringify(val)); return true; }
    catch (e) { console.warn('Stockage impossible :', e); return false; }
  }

  return {
    fichiers: () => lire('fichiers', []),
    enregistrerFichiers: f => ecrire('fichiers', f),
    manuel: () => lire('manuel', {}),
    enregistrerManuel: m => ecrire('manuel', m),
    reglages: () => lire('reglages', { nom: '' }),
    enregistrerReglages: r => ecrire('reglages', r),
    ui: () => lire('ui', {}),
    enregistrerUi: u => ecrire('ui', u),
    toutEffacer() {
      try {
        CLES.forEach(c => localStorage.removeItem(P + c));
        Object.keys(localStorage).filter(k => k.startsWith(P)).forEach(k => localStorage.removeItem(k));
      } catch { /* stockage indisponible : rien à effacer */ }
    },
  };
})();
