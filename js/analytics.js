/* Calculs : période, chiffres clés, agrégations, abonnements récurrents. */
window.Analyse = (() => {
  const mois = d => d.slice(0, 7);
  const ajouterMois = (ym, n) => {
    let [a, m] = ym.split('-').map(Number);
    m += n; a += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1;
    return `${a}-${String(m).padStart(2, '0')}`;
  };
  const listeMois = (de, a) => { const l = []; for (let x = de; x <= a; x = ajouterMois(x, 1)) l.push(x); return l; };

  /* Période ancrée sur le mois de la dernière opération importée
   * (ou le mois actuel s'il est plus récent et a des données). */
  function periode(ops, cle) {
    if (!ops.length) return { mois: [], debut: null, fin: null };
    const dernier = mois(ops.reduce((m, o) => o.date > m ? o.date : m, ''));
    const premier = mois(ops.reduce((m, o) => o.date < m ? o.date : m, '9999'));
    const n = { mois: 1, '3m': 3, '6m': 6, '12m': 12 }[cle];
    const debut = n ? ajouterMois(dernier, -(n - 1)) : premier;
    const d = debut < premier && !n ? premier : debut;
    return { mois: listeMois(d, dernier), debut: d, fin: dernier };
  }

  const dansPeriode = (ops, p) => ops.filter(o => { const m = mois(o.date); return m >= p.debut && m <= p.fin; });

  /* Groupes (champ `nature`) :
   *   depense → seul groupe compté dans les dépenses (chiffres, mois, donut, top, abonnements)
   *   revenu  → entrées
   *   epargne → ni dépense ni revenu ; épargne nette = versements − retours
   *   exclu   → ignoré partout */
  function chiffres(ops, p) {
    let depenses = 0, revenus = 0, voyages = 0, epargne = 0;
    for (const o of ops) {
      if (o.nature === 'depense') { depenses -= o.montant; if (o.categorie === 'Voyages') voyages -= o.montant; }
      else if (o.nature === 'revenu') revenus += o.montant;
      else if (o.nature === 'epargne') epargne -= o.montant;
    }
    const nbMois = Math.max(1, p.mois.length);
    return {
      depenses, revenus, voyages, epargne,
      solde: revenus - depenses,                       // Revenus − Dépenses (hors épargne et exclus)
      tauxEpargne: revenus > 0 ? epargne / revenus : null,
      moyenne: depenses / nbMois, nbMois,
    };
  }

  /* Montant net par mois pour un groupe (`nature`), éventuellement une catégorie.
   * Dépenses et épargne sont comptées en positif quand l'argent sort. */
  function parMois(ops, p, categorie, nature = 'depense') {
    const m = Object.fromEntries(p.mois.map(x => [x, 0]));
    for (const o of ops) {
      if (o.nature !== nature || (categorie && o.categorie !== categorie)) continue;
      const k = mois(o.date); if (k in m) m[k] -= o.montant;
    }
    return p.mois.map(x => ({ mois: x, valeur: round(m[x]) }));
  }

  function parCategorie(ops) {
    const m = new Map();
    for (const o of ops) if (o.nature === 'depense') m.set(o.categorie, (m.get(o.categorie) || 0) - o.montant);
    return [...m].map(([categorie, valeur]) => ({ categorie, valeur: round(valeur) }))
      .filter(x => Math.abs(x.valeur) >= 0.005)
      .sort((a, b) => b.valeur - a.valeur);
  }

  function topCommercants(ops, n = 10) {
    const m = new Map();
    for (const o of ops) {
      if (o.nature !== 'depense' || o.categorie === 'Entre amis') continue;
      const e = m.get(o.commercant) || { commercant: o.commercant, valeur: 0, nb: 0, categorie: o.categorie };
      e.valeur -= o.montant; if (o.montant < 0) e.nb++;
      m.set(o.commercant, e);
    }
    return [...m.values()].filter(e => e.valeur > 0).map(e => ({ ...e, valeur: round(e.valeur) }))
      .sort((a, b) => b.valeur - a.valeur).slice(0, n);
  }

  /* Abonnements / prélèvements récurrents (sur toutes les données) :
   * même commerçant, ≥ 3 débits dans ≥ 3 mois différents, intervalle régulier
   * (hebdo, mensuel, trimestriel, annuel), montant stable (±10 %). */
  const FREQ = [
    { nom: 'Hebdomadaire', min: 5, max: 9, parMois: 52 / 12 },
    { nom: 'Mensuel', min: 25, max: 36, parMois: 1 },
    { nom: 'Trimestriel', min: 80, max: 100, parMois: 1 / 3 },
    { nom: 'Annuel', min: 340, max: 390, parMois: 1 / 12 },
  ];
  const jours = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;
  const mediane = l => { const s = [...l].sort((a, b) => a - b); const i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };

  /* Cœur de la détection : liste d'opérations d'un même commerçant → fréquence ou null. */
  function analyserSerie(l) {
    if (l.length < 3) return null;
    l = [...l].sort((a, b) => a.date.localeCompare(b.date));
    if (new Set(l.map(o => mois(o.date))).size < 3 && l.length < 6) return null;
    const montants = l.map(o => -o.montant);
    const med = mediane(montants);
    const stables = montants.filter(x => Math.abs(x - med) <= med * 0.1).length / montants.length;
    if (stables < 0.75) return null;
    const ecarts = l.slice(1).map((o, i) => jours(l[i].date, o.date));
    const ecart = mediane(ecarts);
    const f = FREQ.find(f => ecart >= f.min && ecart <= f.max);
    if (!f) return null;
    const reguliers = ecarts.filter(e => e >= f.min * 0.8 && e <= f.max * 1.2).length / ecarts.length;
    if (reguliers < 0.8) return null;
    return { f, med, ecart, l };
  }

  function grouper(ops, garder) {
    const g = new Map();
    for (const o of ops) {
      if (!garder(o)) continue;
      if (!g.has(o.commercant)) g.set(o.commercant, []);
      g.get(o.commercant).push(o);
    }
    return g;
  }

  /* Commerçants récurrents sur les opérations brutes (avant catégorisation),
   * pour que la règle « voyage par dates » épargne les abonnements. */
  function commercantsRecurrents(ops) {
    const res = new Set();
    for (const [c, l] of grouper(ops, o => o.montant < 0 && !o.commercant.startsWith('REVOLUT'))) {
      if (analyserSerie(l)) res.add(c);
    }
    return res;
  }

  function recurrents(ops) {
    const res = [];
    const g = grouper(ops, o => o.nature === 'depense' && o.montant < 0 && o.regle !== 'revolut-sortant');
    for (const [commercant, serie] of g) {
      const a = analyserSerie(serie);
      if (!a) continue;
      const { f, med, ecart, l } = a;
      const dernier = l[l.length - 1];
      const prochain = new Date(Date.parse(dernier.date) + ecart * 86400000).toISOString().slice(0, 10);
      res.push({
        commercant, frequence: f.nom, montant: round(med), nb: l.length,
        dernier: dernier.date, prochain, categorie: dernier.categorie,
        coutMensuel: round(med * f.parMois),
        prelevement: l.some(o => (o.type || '').toUpperCase().startsWith('PRELEV')),
      });
    }
    return res.sort((a, b) => b.coutMensuel - a.coutMensuel);
  }

  /* ---------- Voyages ---------- */
  const nbJours = v => Math.round(jours(v.debut, v.fin)) + 1;

  /* Une carte par voyage : total net, avant le départ / sur place, coût par
   * jour, détail par sous-catégorie. S'appuie sur op.voyage / op.phase /
   * op.sousVoyage posés par Categoriseur.rattacher(). */
  function resumeVoyages(ops, voyages) {
    return voyages.map(v => {
      const l = ops.filter(o => o.voyage === v.id && o.nature === 'depense');
      let avant = 0, surPlace = 0;
      const parSous = new Map();
      for (const o of l) {
        if (o.phase === 'avant') avant -= o.montant; else surPlace -= o.montant;
        parSous.set(o.sousVoyage, (parSous.get(o.sousVoyage) || 0) - o.montant);
      }
      const total = avant + surPlace, j = nbJours(v);
      return {
        ...v, jours: j, nb: l.length, total: round(total), avant: round(avant), surPlace: round(surPlace),
        parJour: round(total / j),
        parSous: [...parSous].map(([nom, valeur]) => ({ nom, valeur: round(valeur) })).sort((a, b) => b.valeur - a.valeur),
      };
    }).sort((a, b) => b.debut.localeCompare(a.debut));
  }

  /* Voyages probables non déclarés : au moins 2 opérations « signal » (Grab,
   * Holafly, ville étrangère…) espacées d'au plus N jours, hors voyage déclaré. */
  function suggestionsVoyages(ops, voyages) {
    const N = s => Parser.norm(s).replace(/[^A-Z0-9]+/g, ' ');
    const signaux = REGLES.signauxVoyage.map(m => ' ' + N(m).trim() + ' ');
    const dansVoyage = d => voyages.some(v => d >= v.debut && d <= v.fin);
    const sig = ops.filter(o => o.montant < 0 && !dansVoyage(o.date) && o.nature !== 'epargne' && o.nature !== 'exclu')
      .map(o => ({ o, m: signaux.find(m => (' ' + N(o.simple + ' ' + o.libelle + ' ' + o.infos) + ' ').includes(m)) }))
      .filter(x => x.m)
      .sort((a, b) => a.o.date.localeCompare(b.o.date));
    const groupes = [];
    for (const x of sig) {
      const g = groupes[groupes.length - 1];
      if (g && jours(g.fin, x.o.date) <= REGLES.joursEntreSignaux) { g.fin = x.o.date; g.ops.push(x); }
      else groupes.push({ debut: x.o.date, fin: x.o.date, ops: [x] });
    }
    return groupes.filter(g => g.ops.length >= 2).map(g => ({
      debut: g.debut, fin: g.fin, nb: g.ops.length,
      indices: [...new Set(g.ops.map(x => x.m.trim()))],
      cle: g.debut + '|' + g.fin,
    }));
  }

  function round(x) { return Math.round(x * 100) / 100; }

  return { periode, dansPeriode, chiffres, parMois, parCategorie, topCommercants, recurrents, commercantsRecurrents, resumeVoyages, suggestionsVoyages, listeMois };
})();
