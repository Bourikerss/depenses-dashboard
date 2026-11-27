/* Interface : import, période, tableau de bord, tableau des opérations, réglages. */
(() => {
  const $ = s => document.querySelector(s);
  const euros = Graphes.euros;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dateFr = d => d.split('-').reverse().join('/');
  const PAS = 100;
  const CATEGORIES_FIXES = ['Voyages', 'Entre amis', 'Santé', 'Frais pro remboursés', 'Autres', 'Revenus / Salaire', 'Épargne', 'Exclu'];

  const etat = {
    fichiers: Stockage.fichiers(),
    manuel: Stockage.manuel(),
    reglages: Stockage.reglages(),
    periode: Stockage.ui().periode || '12m',
    ops: [],
    couleurs: new Map(),
    limite: PAS,
  };

  /* ---------- Calcul ---------- */
  function recalculer() {
    etat.ops = Categoriseur.categoriser(Categoriseur.fusionner(etat.fichiers), { nom: etat.reglages.nom, employeur: etat.reglages.employeur, manuel: etat.manuel });
    // Couleurs fixées par catégorie (classement sur tout l'historique),
    // pour qu'un changement de période ne repeigne pas les catégories.
    const tot = Analyse.parCategorie(etat.ops).filter(c => c.valeur > 0);
    // La couleur 3 est réservée au groupe Épargne (graphique mensuel).
    const SLOTS = ['--s1', '--s2', '--s4', '--s5', '--s6', '--s7', '--s8'];
    etat.couleurs = new Map(tot.slice(0, SLOTS.length).map((c, i) => [c.categorie, SLOTS[i]]));
    afficher();
  }
  const couleur = cat => Graphes.css(etat.couleurs.get(cat) || '--s-autre');

  /* ---------- Rendu ---------- */
  function afficher() {
    const vide = !etat.ops.length;
    $('#accueil').hidden = !vide;
    $('#tableau-de-bord').hidden = vide;
    if (vide) { Graphes.toutDetruire(); return; }

    document.querySelectorAll('#periodes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === etat.periode));
    const p = Analyse.periode(etat.ops, etat.periode);
    const ops = Analyse.dansPeriode(etat.ops, p);
    $('#libelle-periode').textContent = p.debut === p.fin
      ? libelleMois(p.debut)
      : `${libelleMois(p.debut)} – ${libelleMois(p.fin)}`;

    const revolutSansNom = !etat.reglages.nom && etat.ops.some(o => o.regle === 'revolut-entrant-moi');
    $('#alerte-nom').hidden = !revolutSansNom;

    afficherKpis(Analyse.chiffres(ops, p));
    Graphes.barresGroupees('g-mois', [
      { nom: 'Dépenses', donnees: Analyse.parMois(ops, p), couleur: Graphes.css('--s1') },
      { nom: 'Épargne', donnees: Analyse.parMois(ops, p, null, 'epargne'), couleur: Graphes.css('--epargne') },
    ]);
    afficherCategories(Analyse.parCategorie(ops));
    Graphes.barres('g-voyages', Analyse.parMois(ops, p, 'Voyages'), couleur('Voyages'));
    afficherTop(Analyse.topCommercants(ops));
    afficherRecurrents(Analyse.recurrents(etat.ops));
    remplirFiltreCategories(ops);
    afficherOperations(ops);
  }

  const libelleMois = ym => { const [a, m] = ym.split('-').map(Number); return new Date(a, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); };

  const pct = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 });
  const signe = v => (v > 0 ? '+' : '') + euros.format(v);
  function afficherKpis(k) {
    const tuile = (titre, valeur, detail) => `<div class="kpi"><div class="titre">${titre}</div><div class="valeur">${valeur}</div><div class="detail">${detail}</div></div>`;
    $('#kpis').innerHTML =
      tuile('Total dépensé', euros.format(k.depenses), 'net des remboursements') +
      tuile('Moyenne mensuelle', euros.format(k.moyenne), `sur ${k.nbMois} mois`) +
      tuile('Voyages', euros.format(k.voyages), 'recharges Revolut − retours') +
      tuile('Revenus − Dépenses', signe(k.solde),
        `revenus ${euros.format(k.revenus)} · dépenses ${euros.format(k.depenses)} · hors épargne`) +
      tuile('Épargné sur la période', signe(k.epargne), 'versements − retours') +
      tuile("Taux d'épargne", k.tauxEpargne == null ? '—' : pct.format(k.tauxEpargne), 'épargne nette / revenus');
  }

  function afficherCategories(cats) {
    // Donut : catégories positives ; celles sans couleur sont regroupées.
    const pos = cats.filter(c => c.valeur > 0);
    const parts = pos.filter(c => etat.couleurs.has(c.categorie)).map(c => ({ ...c, couleur: couleur(c.categorie) }));
    const reste = pos.filter(c => !etat.couleurs.has(c.categorie)).reduce((s, c) => s + c.valeur, 0);
    if (reste > 0) parts.push({ categorie: 'Autres catégories', valeur: Math.round(reste * 100) / 100, couleur: Graphes.css('--s-autre') });
    Graphes.donut('g-cat', parts);

    const ul = $('#liste-cat');
    ul.innerHTML = cats.map(c => `<li class="${c.valeur < 0 ? 'neg' : ''}"><span class="pastille"></span><span class="nom">${esc(c.categorie)}</span><span class="montant">${c.valeur < 0 ? '−' + euros.format(-c.valeur) : euros.format(c.valeur)}</span></li>`).join('');
    ul.querySelectorAll('.pastille').forEach((el, i) => {
      el.style.background = cats[i].valeur > 0 ? couleur(cats[i].categorie) : 'transparent';
      if (cats[i].valeur <= 0) el.style.border = `1.5px solid ${Graphes.css('--positif')}`;
    });
    if (cats.some(c => c.valeur < 0)) {
      ul.insertAdjacentHTML('beforeend', '<li class="discret">En vert : catégories où les remboursements dépassent les dépenses (elles réduisent le total).</li>');
    }
  }

  function afficherTop(top) {
    const max = top[0]?.valeur || 1;
    const ol = $('#top');
    ol.innerHTML = top.length ? top.map(t => `<li><span class="nom" title="${esc(t.categorie)}">${esc(t.commercant)}</span><span class="montant">${euros.format(t.valeur)}</span><span class="barre-h"><span></span></span></li>`).join('')
      : '<li class="discret">Aucune dépense sur la période.</li>';
    ol.querySelectorAll('.barre-h span').forEach((el, i) => { el.style.width = `${Math.max(2, top[i].valeur / max * 100)}%`; });
  }

  function afficherRecurrents(rec) {
    $('#recurrents').innerHTML = rec.length
      ? `<thead><tr><th>Commerçant</th><th>Fréquence</th><th class="montant">Montant</th><th class="montant">/ mois</th><th>Prochain</th></tr></thead><tbody>` +
        rec.map(r => `<tr><td>${esc(r.commercant)}${r.prelevement ? ' <span class="badge">prélèvement</span>' : ''}<div class="discret">${esc(r.categorie)} · ${r.nb} fois</div></td><td>${r.frequence}</td><td class="montant">${euros.format(r.montant)}</td><td class="montant">${euros.format(r.coutMensuel)}</td><td>${dateFr(r.prochain)}</td></tr>`).join('') +
        `</tbody><tfoot><tr><th colspan="3">Total estimé</th><th class="montant">${euros.format(rec.reduce((s, r) => s + r.coutMensuel, 0))}</th><th></th></tr></tfoot>`
      : '<tbody><tr><td class="discret">Aucun prélèvement récurrent détecté pour l\'instant.</td></tr></tbody>';
  }

  function toutesCategories() {
    return [...new Set([...etat.ops.map(o => o.categorie), ...CATEGORIES_FIXES])].sort((a, b) => a.localeCompare(b, 'fr'));
  }

  function remplirFiltreCategories(ops) {
    const sel = $('#f-categorie');
    const actuel = sel.value;
    const cats = [...new Set(ops.map(o => o.categorie))].sort((a, b) => a.localeCompare(b, 'fr'));
    sel.innerHTML = '<option value="">Toutes les catégories</option>' + cats.map(c => `<option>${esc(c)}</option>`).join('');
    sel.value = cats.includes(actuel) ? actuel : '';
  }

  function filtrer(ops) {
    const q = Parser.norm($('#f-recherche').value);
    const cat = $('#f-categorie').value;
    const nat = $('#f-nature').value;
    return ops.filter(o => {
      if (cat && o.categorie !== cat) return false;
      if (nat && o.nature !== nat) return false;
      if (!q) return true;
      const m = Math.abs(o.montant);
      const texte = Parser.norm([o.simple, o.libelle, o.infos, o.categorie, o.catBanque, o.badge].join(' '))
        + ' ' + m.toFixed(2) + ' ' + m.toFixed(2).replace('.', ',') + ' ' + String(m).replace('.', ',');
      return q.split(' ').every(mot => texte.includes(mot));
    });
  }

  function afficherOperations(opsPeriode) {
    const ops = filtrer(opsPeriode);
    const visibles = ops.slice(0, etat.limite);
    const cats = toutesCategories();
    const total = ops.reduce((s, o) => s + (o.nature === 'depense' || o.nature === 'revenu' ? o.montant : 0), 0);
    $('#resume-ops').textContent = `${ops.length} opération${ops.length > 1 ? 's' : ''} · revenus − dépenses ${signe(total)} (hors épargne et exclues)`;
    $('#ops').innerHTML = `<thead><tr><th>Date</th><th>Libellé</th><th>Catégorie</th><th class="col-banque">Catégorie banque</th><th class="montant">Montant</th></tr></thead><tbody>` +
      visibles.map(o => {
        const opts = (o.regle === 'manuel' ? '<option value="__auto">↺ Revenir à la règle</option>' : '')
          + cats.map(c => `<option${c === o.categorie ? ' selected' : ''}>${esc(c)}</option>`).join('');
        const sous = o.libelle && Parser.norm(o.libelle) !== Parser.norm(o.simple) ? o.libelle : '';
        return `<tr class="${o.nature === 'exclu' ? 'exclu' : ''}">
          <td class="chiffre">${dateFr(o.date)}</td>
          <td><div class="lib">${esc(o.simple || o.libelle)}</div><div class="sous">${esc([sous, o.infos].filter(Boolean).join(' · '))}</div></td>
          <td><select data-id="${esc(o.id)}" aria-label="Catégorie">${opts}</select><br><span class="badge regle ${o.regle === 'manuel' ? 'manuel' : ''}" title="Règle qui a classé l'opération">${esc(o.badge)}</span></td>
          <td class="col-banque"><span class="sous">${esc(o.catBanque || '—')}</span></td>
          <td class="montant ${o.montant > 0 ? 'credit' : ''}">${o.montant > 0 ? '+' : ''}${euros.format(o.montant)}</td>
        </tr>`;
      }).join('') + '</tbody>';
    $('#plus').hidden = ops.length <= etat.limite;
  }

  /* ---------- Import ---------- */
  async function importer(fichiers) {
    const avant = Categoriseur.fusionner(etat.fichiers).length;
    let ajoutees = 0;
    for (const f of fichiers) {
      try {
        const r = Parser.lire(f.name, await f.arrayBuffer());
        if (!r.operations.length) { toast(`${f.name} : aucune opération trouvée.`); continue; }
        etat.fichiers = etat.fichiers.filter(x => x.nom !== f.name);
        etat.fichiers.push({ nom: f.name, importeLe: new Date().toISOString(), ops: r.operations });
        ajoutees += r.operations.length;
      } catch (e) {
        console.error(e);
        toast(`${f.name} : ${e.message}`, 6000);
        return;
      }
    }
    if (!ajoutees) return;
    const ok = Stockage.enregistrerFichiers(etat.fichiers);
    recalculer();
    const nouvelles = etat.ops.length - avant;
    toast(`${ajoutees} lignes lues, ${nouvelles} nouvelles opérations` + (ajoutees > nouvelles ? ` (${ajoutees - nouvelles} déjà connues)` : '') +
      (ok ? '.' : '. Attention : stockage local plein, données non sauvegardées.'), 5000);
  }

  async function chargerExemple() {
    try {
      const rep = await fetch('exemple-anonyme.xlsx');
      if (!rep.ok) throw new Error(rep.status);
      const blob = await rep.blob();
      await importer([new File([blob], 'exemple-anonyme.xlsx')]);
    } catch (e) {
      toast("Impossible de charger l'exemple depuis le site (si tu as ouvert le fichier index.html directement, glisse plutôt exemple-anonyme.xlsx).", 6000);
    }
  }

  /* ---------- Réglages ---------- */
  function ouvrirReglages() {
    $('#r-nom').value = etat.reglages.nom || '';
    $('#r-employeur').value = etat.reglages.employeur || '';
    afficherFichiers();
    $('#reglages').showModal();
  }

  function afficherFichiers() {
    const ul = $('#r-fichiers');
    ul.innerHTML = etat.fichiers.length
      ? etat.fichiers.map((f, i) => `<li><span>${esc(f.nom)} <span class="discret">· ${f.ops.length} lignes</span></span><button type="button" class="lien" data-retirer="${i}">Retirer</button></li>`).join('')
      : '<li class="discret">Aucun fichier.</li>';
    const n = Object.keys(etat.manuel).length;
    $('#r-manuel').innerHTML = n ? `${n} recatégorisation${n > 1 ? 's' : ''} manuelle${n > 1 ? 's' : ''}. <button type="button" class="lien" id="r-reset">Tout réinitialiser</button>` : '';
  }

  /* ---------- Divers ---------- */
  let minuterie;
  function toast(msg, duree = 3500) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(minuterie); minuterie = setTimeout(() => { t.hidden = true; }, duree);
  }

  /* ---------- Événements ---------- */
  $('#fichier').addEventListener('change', e => { importer([...e.target.files]); e.target.value = ''; });
  $('#btn-exemple').addEventListener('click', chargerExemple);
  $('#btn-reglages').addEventListener('click', ouvrirReglages);
  $('#lien-reglages').addEventListener('click', ouvrirReglages);

  $('#btn-effacer').addEventListener('click', () => {
    if (!confirm('Effacer toutes tes données de ce navigateur ?\n\nFichiers importés, recatégorisations et réglages seront supprimés. Cette action est définitive.')) return;
    Stockage.toutEffacer();
    Object.assign(etat, { fichiers: [], manuel: {}, reglages: { nom: '', employeur: '' }, ops: [], limite: PAS });
    afficher();
    toast('Toutes tes données ont été effacées de ce navigateur.');
  });

  $('#periodes').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    etat.periode = b.dataset.p; etat.limite = PAS;
    Stockage.enregistrerUi({ ...Stockage.ui(), periode: etat.periode });
    afficher();
  });

  let attente;
  const rafraichirTable = () => { etat.limite = PAS; const p = Analyse.periode(etat.ops, etat.periode); afficherOperations(Analyse.dansPeriode(etat.ops, p)); };
  $('#f-recherche').addEventListener('input', () => { clearTimeout(attente); attente = setTimeout(rafraichirTable, 150); });
  $('#f-categorie').addEventListener('change', rafraichirTable);
  $('#f-nature').addEventListener('change', rafraichirTable);
  $('#plus').addEventListener('click', () => { etat.limite += PAS; const p = Analyse.periode(etat.ops, etat.periode); afficherOperations(Analyse.dansPeriode(etat.ops, p)); });

  $('#ops').addEventListener('change', e => {
    const sel = e.target.closest('select[data-id]'); if (!sel) return;
    if (sel.value === '__auto') delete etat.manuel[sel.dataset.id];
    else etat.manuel[sel.dataset.id] = sel.value;
    Stockage.enregistrerManuel(etat.manuel);
    const limite = etat.limite;
    recalculer();
    etat.limite = limite;
  });

  $('#reglages').addEventListener('click', e => {
    const r = e.target.closest('[data-retirer]');
    if (r) {
      etat.fichiers.splice(+r.dataset.retirer, 1);
      Stockage.enregistrerFichiers(etat.fichiers);
      afficherFichiers(); recalculer();
    }
    if (e.target.id === 'r-reset' && confirm('Supprimer toutes tes recatégorisations manuelles ?')) {
      etat.manuel = {}; Stockage.enregistrerManuel({}); afficherFichiers(); recalculer();
    }
  });
  $('#reglages').addEventListener('close', () => {
    if ($('#reglages').returnValue !== 'ok') return;
    etat.reglages = { ...etat.reglages, nom: $('#r-nom').value.trim(), employeur: $('#r-employeur').value.trim() };
    Stockage.enregistrerReglages(etat.reglages);
    recalculer();
  });

  // Glisser-déposer n'importe où sur la page.
  let profondeur = 0;
  const voile = $('#voile-depot');
  const avecFichiers = e => [...(e.dataTransfer?.types || [])].includes('Files');
  window.addEventListener('dragenter', e => { if (!avecFichiers(e)) return; e.preventDefault(); profondeur++; voile.hidden = false; });
  window.addEventListener('dragleave', () => { if (--profondeur <= 0) { profondeur = 0; voile.hidden = true; } });
  window.addEventListener('dragover', e => { if (avecFichiers(e)) e.preventDefault(); });
  window.addEventListener('drop', e => {
    if (!avecFichiers(e)) return;
    e.preventDefault(); profondeur = 0; voile.hidden = true;
    importer([...e.dataTransfer.files]);
  });

  // Redessine les graphiques si le thème clair/sombre change.
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (etat.ops.length) afficher(); });

  recalculer();
})();
