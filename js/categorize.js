/* Fusion des fichiers (dédoublonnage) et application des règles de rules.js. */
window.Categoriseur = (() => {
  const N = s => Parser.norm(s);
  const CIVILITES = new Set(['M', 'MR', 'MME', 'MLLE', 'MM', 'MONSIEUR', 'MADAME', 'OU', 'ET', 'VIR', 'INST', 'SEPA', 'VIREMENT', 'DE', 'VERS']);

  /* Empreinte d'une opération : date + montant + libellé normalisé. */
  const empreinte = op => `${op.date}|${op.montant.toFixed(2)}|${N(op.libelle || op.simple)}`;

  /* Dédoublonnage ENTRE fichiers : pour chaque empreinte, on garde le nombre
   * maximal d'occurrences trouvé dans UN SEUL fichier. Deux opérations
   * identiques dans un même fichier sont donc conservées. */
  function fusionner(fichiers) {
    const parEmpreinte = new Map(); // fp -> { fichier, ops[] } (fichier qui en a le plus)
    for (const f of fichiers) {
      const local = new Map();
      for (const op of f.ops) {
        const fp = empreinte(op);
        if (!local.has(fp)) local.set(fp, []);
        local.get(fp).push(op);
      }
      for (const [fp, ops] of local) {
        const actuel = parEmpreinte.get(fp);
        if (!actuel || ops.length > actuel.ops.length) parEmpreinte.set(fp, { fichier: f.nom, ops });
      }
    }
    const res = [];
    for (const [fp, { fichier, ops }] of parEmpreinte) {
      ops.forEach((op, k) => res.push({ ...op, id: `${fp}#${k}`, fichier }));
    }
    return res.sort((a, b) => b.date.localeCompare(a.date) || a.montant - b.montant);
  }

  const mots = s => N(s).split(/[\s\-\/,]+/).filter(Boolean);
  const contient = (texte, mot) => {
    const t = ' ' + N(texte) + ' ', m = N(mot);
    if (!m) return false;
    return t.includes(m);
  };
  const commencePar = (texte, mot) => N(texte).startsWith(N(mot));
  // Mot entier : « PEA » ne trouve pas « PEAGE », « LEP » pas « LEPRINCE ».
  const contientMot = (texte, mot) => {
    const m = N(mot);
    if (!m) return false;
    const t = ' ' + N(texte).replace(/[^A-Z0-9]+/g, ' ') + ' ';
    return t.includes(' ' + m.replace(/[^A-Z0-9]+/g, ' ').trim() + ' ');
  };

  /* Clé « commerçant » : libellé simplifié sans préfixe CB/PRLV ni numéros. */
  function cleCommercant(op) {
    return N(op.simple || op.libelle)
      .replace(/^(CB|PRLV|PRLV SEPA|VIR|VIR SEPA|VIR INST|CARTE)\s+/, '')
      .replace(/\bFACT\b.*$/, '')
      .replace(/\b\d[\d\s]*\b/g, ' ')
      .replace(/\s+/g, ' ').trim() || N(op.libelle);
  }

  function libelleCategorie(nom) {
    if (!nom) return 'Autres';
    return REGLES.libelles[N(nom)] || nom.trim();
  }

  function typePourCategorie(cat) {
    const n = N(cat);
    if (n === 'EXCLU') return 'exclu';
    if (n === 'EPARGNE') return 'epargne';
    if (n.startsWith('REVENUS')) return 'revenu';
    return 'depense';
  }

  /* Catégorise toutes les opérations. `manuel` = { id: categorie }. */
  function categoriser(ops, { nom = '', employeur = '', manuel = {} } = {}) {
    const nomMots = mots(nom).filter(m => !CIVILITES.has(m));
    const achats = new Map(); // commerçant -> [{date, categorie}]
    let incertain = false;

    const ctx = {
      contient, contientMot, commencePar,
      employeur: N(employeur || REGLES.employeur),
      estVirement: op => op.type.startsWith('VIR'),
      estEntreprise: texte => {
        const t = ' ' + N(texte).replace(/[^A-Z0-9.&' ]/g, ' ') + ' ';
        return REGLES.marqueursEntreprise.some(m => t.includes(' ' + N(m) + ' '));
      },
      // true / false, ou null si le nom n'est pas réglé.
      estMoi: texte => {
        if (!nomMots.length) { incertain = true; return null; }
        const t = new Set(mots(texte));
        return nomMots.every(m => t.has(m));
      },
      categorieDernierAchat: op => {
        const l = achats.get(op.cle);
        if (!l || !l.length) return null;
        const avant = l.filter(a => a.date <= op.date);
        return (avant.length ? avant[avant.length - 1] : l[0]).categorie;
      },
    };

    // Débits d'abord (dans l'ordre chronologique) pour que les
    // remboursements carte trouvent la catégorie du dernier achat.
    const ordre = [...ops].sort((a, b) => (a.montant < 0) === (b.montant < 0) ? a.date.localeCompare(b.date) : (a.montant < 0 ? -1 : 1));

    for (const op of ordre) {
      const o = {
        simple: N(op.simple), libelle: N(op.libelle), infos: N(op.infos), type: N(op.type),
        cat: N(op.cat), sousCat: N(op.sousCat), montant: op.montant,
        debit: op.montant < 0, credit: op.montant > 0, cle: cleCommercant(op), date: op.date,
      };
      op.commercant = o.cle;
      op.catBanque = [op.cat, op.sousCat].filter(Boolean).join(' › ');

      let r = null;
      if (manuel[op.id]) {
        const c = libelleCategorie(manuel[op.id]);
        r = { categorie: c, type: typePourCategorie(c), regle: 'manuel', badge: 'Manuel' };
      }
      if (!r) {
        for (const regle of REGLES.ordre) {
          incertain = false;
          let ok = false;
          try { ok = regle.si(o, ctx); } catch (e) { console.warn('Règle', regle.id, e); }
          if (!ok) continue;
          const a = typeof regle.alors === 'function' ? regle.alors(o, ctx) : regle.alors;
          r = { categorie: libelleCategorie(a.categorie), type: a.type, regle: regle.id,
                badge: regle.badge + (incertain ? ' (nom à régler)' : '') };
          break;
        }
      }
      if (!r) r = parDefaut(op, o);
      op.categorie = r.categorie; op.nature = r.type; op.regle = r.regle; op.badge = r.badge;
      if (o.debit && op.nature === 'depense') {
        if (!achats.has(o.cle)) achats.set(o.cle, []);
        achats.get(o.cle).push({ date: op.date, categorie: op.categorie });
      }
    }
    return ops;
  }

  function parDefaut(op, o) {
    if (!o.cat) {
      const texte = o.simple + ' ' + o.libelle;
      for (const [cat, liste] of Object.entries(REGLES.motsClesSecours)) {
        const m = liste.find(k => texte.includes(N(k)));
        if (m) return { categorie: cat, type: 'depense', regle: 'mot-cle', badge: 'Mot-clé : ' + m };
      }
      return o.credit
        ? { categorie: 'Revenus', type: 'revenu', regle: 'defaut', badge: 'Par défaut' }
        : { categorie: 'Autres', type: 'depense', regle: 'defaut', badge: 'Par défaut' };
    }
    if (REGLES.categoriesRevenus.some(c => o.cat.startsWith(N(c)))) {
      return { categorie: 'Revenus / ' + (op.sousCat || 'Autres'), type: 'revenu', regle: 'banque', badge: 'Banque' };
    }
    return { categorie: libelleCategorie(op.cat), type: 'depense', regle: 'banque', badge: 'Banque' };
  }

  return { fusionner, categoriser, empreinte, cleCommercant, typePourCategorie, libelleCategorie };
})();
