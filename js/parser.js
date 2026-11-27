/* Lecture des exports bancaires (.xlsx, .xls, .csv) — 100 % dans le navigateur.
 * Détecte : encodage (UTF-8 / Latin-1), séparateur, ligne d'en-tête,
 * colonnes (date, libellés, débit/crédit ou montant signé…). */
window.Parser = (() => {
  /* Normalisation : majuscules, sans accents (même mal encodés), espaces réduits. */
  function norm(s) {
    if (s == null) return '';
    return String(s)
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toUpperCase()
      .replace(/[’`´]/g, "'")
      .replace(/[^\x20-\x7E]/g, ' ')   // caractères mal encodés résiduels
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Rôles de colonnes : alias par ordre de priorité (normalisés).
  const ROLES = [
    ['simple', ['LIBELLE SIMPLIFIE']],
    ['sousCat', ['SOUS CATEGORIE', 'SOUS-CATEGORIE']],
    ['cat', ['CATEGORIE']],
    ['infos', ['INFORMATIONS COMPLEMENTAIRES', 'INFORMATIONS', 'DETAIL', 'DETAILS']],
    ['type', ['TYPE OPERATION', "TYPE D'OPERATION", 'TYPE']],
    ['date', ['DATE OPERATION', "DATE D'OPERATION", "DATE DE L'OPERATION", 'DATE', 'DATE DE COMPTABILISATION', 'DATE COMPTABLE', 'DATE DE VALEUR']],
    ['libelle', ['LIBELLE OPERATION', 'LIBELLE', 'LIBELLES', 'INTITULE', 'DESCRIPTION', 'NATURE DE L\'OPERATION']],
    ['reference', ['REFERENCE']],
    ['debit', ['DEBIT', 'DEBITS', 'DEBIT EUROS', 'DEBIT (EUR)']],
    ['credit', ['CREDIT', 'CREDITS', 'CREDIT EUROS', 'CREDIT (EUR)']],
    ['montant', ['MONTANT', 'MONTANT (EUR)', 'MONTANT EN EUROS', 'MONTANT EUR']],
  ];

  function detecterColonnes(entetes) {
    const h = entetes.map(norm);
    const pris = new Set();
    const cols = {};
    // 1er passage : égalité exacte (par priorité d'alias) ; 2e : préfixe.
    for (const mode of ['exact', 'prefixe']) {
      for (const [role, alias] of ROLES) {
        if (cols[role] != null) continue;
        for (const a of alias) {
          const i = h.findIndex((x, j) => !pris.has(j) && (mode === 'exact' ? x === a : x.startsWith(a)));
          if (i >= 0) { cols[role] = i; pris.add(i); break; }
        }
      }
    }
    return cols;
  }

  function enteteValide(cols) {
    return cols.date != null && (cols.montant != null || cols.debit != null || cols.credit != null)
      && (cols.libelle != null || cols.simple != null);
  }

  /* Montant : nombre, ou texte « -1 234,56 € », « 1.234,56 », « (12,50) ». */
  function lireMontant(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    let s = String(v).replace(/[\s  €]|EUR/gi, '');
    if (!s) return null;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (s.endsWith('-')) { neg = true; s = s.slice(0, -1); }
    if (s.includes(',') && s.includes('.')) {
      // le dernier séparateur est la décimale
      s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    } else {
      s = s.replace(',', '.');
    }
    const n = parseFloat(s);
    if (!isFinite(n)) return null;
    return neg ? -Math.abs(n) : n;
  }

  const pad = n => String(n).padStart(2, '0');

  /* Date → 'AAAA-MM-JJ'. Accepte un numéro de série Excel, JJ/MM/AAAA, JJ/MM/AA, AAAA-MM-JJ. */
  function lireDate(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') {
      if (v < 20000 || v > 80000) return null;
      const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v * 86400000));
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    }
    if (v instanceof Date) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
    if (m) {
      let a = +m[3]; if (a < 100) a += 2000;
      return `${a}-${pad(+m[2])}-${pad(+m[1])}`;
    }
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    return null;
  }

  function decoderTexte(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, ''); }
    catch { return new TextDecoder('windows-1252').decode(buf); }
  }

  function detecterSeparateur(texte) {
    const lignes = texte.split(/\r?\n/).slice(0, 30).filter(Boolean);
    let meilleur = ';', score = -1;
    for (const sep of [';', '\t', ',', '|']) {
      const comptes = lignes.map(l => l.split(sep).length - 1);
      const max = Math.max(0, ...comptes);
      const s = max * comptes.filter(c => c === max).length;
      if (s > score) { score = s; meilleur = sep; }
    }
    return meilleur;
  }

  function estClasseur(nom, buf) {
    const b = new Uint8Array(buf.slice(0, 8));
    const zip = b[0] === 0x50 && b[1] === 0x4b;               // .xlsx
    const ole = b[0] === 0xd0 && b[1] === 0xcf;               // .xls
    return zip || ole || /\.(xlsx|xlsm|xls|ods)$/i.test(nom);
  }

  /* Point d'entrée : nom du fichier + ArrayBuffer → { operations, colonnes, ignorees }. */
  function lire(nom, buf) {
    let lignes;
    if (estClasseur(nom, buf)) {
      const wb = XLSX.read(buf, { type: 'array', cellDates: false });
      // Première feuille qui contient un en-tête reconnaissable.
      for (const sn of wb.SheetNames) {
        const l = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: null, blankrows: false });
        if (trouverEntete(l)) { lignes = l; break; }
      }
      if (!lignes) throw new Error("Aucune feuille ne contient d'en-tête reconnu (date, libellé, débit/crédit ou montant).");
    } else {
      const texte = decoderTexte(buf);
      const FS = detecterSeparateur(texte);
      const wb = XLSX.read(texte, { type: 'string', raw: true, FS });
      lignes = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null, blankrows: false });
    }
    const e = trouverEntete(lignes);
    if (!e) throw new Error("En-tête introuvable : il faut au moins une colonne date, un libellé et un montant (ou débit/crédit).");
    const { index, cols } = e;
    const operations = [];
    let ignorees = 0;
    const txt = (r, k) => (cols[k] == null || r[cols[k]] == null) ? '' : String(r[cols[k]]).trim();

    for (const r of lignes.slice(index + 1)) {
      const date = lireDate(r[cols.date]);
      let montant = null;
      if (cols.montant != null) montant = lireMontant(r[cols.montant]);
      if (montant == null && (cols.debit != null || cols.credit != null)) {
        const d = cols.debit != null ? lireMontant(r[cols.debit]) : null;
        const c = cols.credit != null ? lireMontant(r[cols.credit]) : null;
        if (d) montant = -Math.abs(d);
        else if (c) montant = Math.abs(c);
        else if (d === 0 || c === 0) montant = 0;
      }
      if (!date || montant == null || montant === 0) { ignorees++; continue; }
      operations.push({
        date,
        montant: Math.round(montant * 100) / 100,
        simple: txt(r, 'simple'),
        libelle: txt(r, 'libelle') || txt(r, 'simple'),
        infos: txt(r, 'infos'),
        type: txt(r, 'type'),
        cat: txt(r, 'cat'),
        sousCat: txt(r, 'sousCat'),
      });
    }
    return { operations, colonnes: cols, ignorees };
  }

  function trouverEntete(lignes) {
    for (let i = 0; i < Math.min(lignes.length, 40); i++) {
      const r = lignes[i];
      if (!r || r.filter(x => x != null && x !== '').length < 2) continue;
      const cols = detecterColonnes(r.map(x => x == null ? '' : String(x)));
      if (enteteValide(cols)) return { index: i, cols };
    }
    return null;
  }

  return { lire, norm, lireMontant, lireDate, detecterColonnes };
})();
