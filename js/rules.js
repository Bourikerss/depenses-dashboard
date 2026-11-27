/* =====================================================================
 * RÈGLES DE CATÉGORISATION — fichier fait pour être modifié à la main.
 *
 * Principe :
 *  1. Chaque opération garde la catégorie donnée par la banque (« Categorie »).
 *  2. Les règles ci-dessous la surchargent, testées DANS L'ORDRE : la
 *     première dont la condition `si` est vraie gagne.
 *  3. Une recatégorisation faite à la main dans l'interface passe avant tout.
 *
 * Les textes sont comparés après normalisation : MAJUSCULES, sans accents,
 * espaces multiples réduits. Écris donc tes mots-clés sans accent
 * (« ENVOYE DEPUIS REVOLUT », pas « Envoyé depuis Revolut »).
 *
 * Champs disponibles dans `op` (déjà normalisés) :
 *   op.simple  « Libelle simplifie »        op.libelle « Libelle operation »
 *   op.infos   « Informations complementaires »
 *   op.type    « Type operation »           op.cat / op.sousCat (banque)
 *   op.montant nombre signé (négatif = débit)   op.debit / op.credit (booléens)
 *
 * `type` du résultat :
 *   'depense' → compte dans les dépenses. Un crédit dans une catégorie de
 *               dépense vient EN DÉDUCTION de cette catégorie.
 *   'revenu'  → compte dans les entrées.
 *   'epargne' → ni dépense ni revenu : groupe Épargne (débit = épargné,
 *               crédit = retour depuis l'épargne).
 *   'exclu'   → ni dépense ni revenu (virements entre tes comptes…).
 * ===================================================================== */

window.REGLES = {
  /* ---- Paramètres ---------------------------------------------------- */

  // Employeur par défaut (règles salaire et frais pro). Le nom saisi dans
  // « Réglages » le remplace : il reste dans ton navigateur, pas dans le dépôt.
  employeur: 'EXEMPLE SA',

  // Mots qui signalent une entreprise ou un organisme : un virement dont
  // l'émetteur ou le bénéficiaire en contient un n'est PAS « Entre amis ».
  marqueursEntreprise: [
    'SA', 'SAS', 'SASU', 'SARL', 'EURL', 'SCI', 'SNC', 'GIE', 'SE', 'LTD', 'GMBH', 'INC',
    'CAF', 'CPAM', 'C.P.A.M.', 'URSSAF', 'DGFIP', 'TRESOR', 'IMPOTS', 'POLE EMPLOI',
    'FRANCE TRAVAIL', 'BANQUE', 'ASSURANCE', 'ASSURANCES', 'MUTUELLE',
    'MAIRIE', 'UNIVERSITE', 'CROUS', 'SNCF', 'AMAZON', 'PAYPAL', 'REVOLUT', 'EXEMPLE',
  ],

  // Épargne : mots (entiers) qui signalent un compte d'épargne ou d'investissement.
  // Débit = argent mis de côté, crédit = argent qui en revient.
  motsEpargne: ['LIVRET', 'LDDS', 'LEP', 'PEA', 'TRADE REPUBLIC', 'XTB', 'ASSURANCE VIE'],

  // Réservations de voyage (mots entiers, cherchés dans les libellés).
  motsReservation: [
    'BOOKING', 'BKG', 'FLIGHTS ON BOOK', 'HOLAFLY', 'AIRBNB', 'RYANAIR', 'EASYJET', 'TRANSAVIA',
    'VUELING', 'AIR FRANCE', 'LUFTHANSA', 'KLM', 'VOLOTEA', 'WIZZ AIR', 'EXPEDIA', 'HOSTELWORLD',
    'AGODA', 'HOTELS.COM', 'TRAINLINE', 'OPODO', 'KIWI.COM', 'AIRALO',
  ],

  // Voyages : nombre de jours avant le départ pendant lesquels une recharge
  // Revolut est rattachée au voyage, et jours après le retour pendant
  // lesquels un retour d'argent depuis Revolut l'est aussi.
  joursRevolutAvant: 15,
  joursRevolutApres: 30,
  // Une réservation faite avant un voyage y est rattachée d'office si le
  // départ a lieu dans ce délai (tu peux toujours changer dans le tableau).
  joursReservationMax: 180,

  // Détection de voyages non déclarés : plusieurs opérations contenant un de
  // ces mots, sur des jours consécutifs, hors de tout voyage déclaré.
  signauxVoyage: [
    'GRAB', 'HOLAFLY', 'AIRALO', 'BOLT', 'GOJEK', 'DIDI', 'CABIFY', 'FREENOW',
    'HORS ZONE EURO', 'OP ETRANGER', 'COMMISSION INTERNATIONALE',
    'BANGKOK', 'PHUKET', 'BALI', 'HANOI', 'TOKYO', 'SEOUL', 'SINGAPORE', 'KUALA LUMPUR',
    'LONDON', 'DUBLIN', 'LISBOA', 'PORTO', 'MADRID', 'BARCELONA', 'ROMA', 'MILANO',
    'BERLIN', 'AMSTERDAM', 'BRUXELLES', 'PRAHA', 'BUDAPEST', 'NEW YORK', 'MONTREAL',
  ],
  // Écart maximal (en jours) entre deux signaux d'un même voyage détecté
  // (en voyage, on ne prend pas un Grab tous les jours).
  joursEntreSignaux: 7,

  // Organismes de remboursement de soins (en plus de la sous-catégorie banque).
  organismesSante: ['CPAM', 'C.P.A.M.', 'AMELI', 'MUTUELLE', 'HARMONIE', 'MGEN', 'ALAN'],

  // Noms affichés pour les catégories de la banque (clé = nom normalisé).
  // Sert aussi à fusionner « Sante » et « Santé ».
  libelles: {
    'SANTE': 'Santé',
    'LOISIRS ET SORTIES': 'Loisirs et sorties',
    'VIE QUOTIDIENNE': 'Vie quotidienne',
    "REVENUS ET RENTREES D'ARGENT": "Revenus et rentrées d'argent",
    'ETUDES ET ENFANTS': 'Études et enfants',
    'IMPOTS ET TAXES': 'Impôts et taxes',
  },

  // Utilisé UNIQUEMENT pour les fichiers sans colonne « Categorie »
  // (export d'une autre banque). Mots-clés cherchés dans les libellés.
  motsClesSecours: {
    'Courses': ['CARREFOUR', 'LECLERC', 'AUCHAN', 'LIDL', 'INTERMARCHE', 'MONOPRIX', 'FRANPRIX', 'SUPER U', 'ALDI', 'CASINO'],
    'Restaurants': ['RESTAURANT', 'KFC', 'MCDO', 'MC DONALD', 'BURGER', 'SUSHI', 'PIZZA', 'UBER EATS', 'DELIVEROO', 'BOULANGERIE'],
    'Transports': ['SNCF', 'TOTAL', 'ESSO', 'SHELL', 'BP ', 'UBER', 'RATP', 'BLABLACAR', 'PEAGE', 'VINCI'],
    'Abonnements': ['NETFLIX', 'SPOTIFY', 'DEEZER', 'DISNEY', 'APPLE.COM', 'GOOGLE', 'FREE MOBILE', 'SFR', 'BOUYGUES', 'ORANGE'],
    'Logement': ['LOYER', 'EDF', 'ENGIE', 'VEOLIA', 'ASSURANCE HABITATION'],
    'Loisirs': ['CINEMA', 'FNAC', 'STEAM', 'PLAYSTATION', 'CONCERT', 'BASIC FIT', 'DECATHLON'],
    'Shopping': ['AMAZON', 'ZARA', 'H&M', 'KIABI', 'IKEA', 'ACTION'],
    'Santé': ['PHARMACIE', 'MEDECIN', 'DOCTOLIB', 'DENTISTE', 'OPTICIEN'],
  },

  /* ---- Règles, dans l'ordre ------------------------------------------ */
  // `badge` = texte court affiché dans le tableau pour vérifier.
  // `si(op, ctx)` = condition. `alors` = { categorie, type } ou fonction.
  // ctx.contient(texte, mot) / ctx.contientMot(texte, mot) (mot entier :
  // « PEA » ne trouve pas « PEAGE ») / ctx.commencePar(texte, mot) / ctx.estMoi(nom)
  // ctx.estEntreprise(texte) / ctx.estVirement(op) / ctx.employeur
  // ctx.voyageA(date) → voyage déclaré qui contient la date (ou null)
  // ctx.estRecurrent(op) → commerçant prélevé régulièrement (abonnement)
  // ctx.mentionneRevolut(op)
  ordre: [
    /* ---- 1. Épargne -------------------------------------------------- */
    {
      id: 'epargne-sortie',
      badge: 'Épargne (versement)',
      // Versement vers l'épargne : mot d'épargne dans le libellé, ou
      // virement vers mon propre nom (nom saisi dans les Réglages).
      // Tout ce qui mentionne Revolut est laissé aux règles Revolut.
      si: (op, c) => op.debit && !c.mentionneRevolut(op)
        && (REGLES.motsEpargne.some(m => c.contientMot(op.simple + ' ' + op.libelle, m))
          || (c.estVirement(op) && c.estMoi(op.simple + ' ' + op.libelle) === true)),
      alors: { categorie: 'Épargne', type: 'epargne' },
    },
    {
      id: 'epargne-retour',
      badge: 'Épargne (retour)',
      // Retour depuis l'épargne : « VIR. VERS COMPTE CHEQUE » en crédit,
      // virement reçu de mon propre nom, ou mot d'épargne en crédit.
      si: (op, c) => op.credit && !c.mentionneRevolut(op)
        && (c.contient(op.simple + ' ' + op.libelle, 'VERS COMPTE CHEQUE')
          || REGLES.motsEpargne.some(m => c.contientMot(op.simple + ' ' + op.libelle, m))
          || (c.estVirement(op) && c.estMoi(op.simple + ' ' + op.libelle) === true)),
      alors: { categorie: 'Épargne', type: 'epargne' },
    },

    /* ---- 2. Virements internes -------------------------------------- */
    {
      id: 'exclue',
      badge: 'Transaction exclue',
      // Autres virements internes marqués par la banque.
      si: (op, c) => c.commencePar(op.cat, 'TRANSACTION EXCLUE'),
      alors: { categorie: 'Exclu', type: 'exclu' },
    },

    /* ---- 3. Voyages déclarés (Réglages › Mes voyages) --------------- */
    {
      id: 'voyage-dates',
      badge: 'Voyage (dates)',
      // Paiement carte dont la date d'opération tombe dans un voyage déclaré.
      // Exceptions : abonnements récurrents (salle de sport, streaming…) et
      // recharges Revolut (gérées plus bas). Les prélèvements ne sont pas
      // des paiements carte, ils gardent donc leur catégorie.
      si: (op, c) => op.debit && op.type.startsWith('CARTE') && c.voyageA(op.date)
        && !c.estRecurrent(op) && !c.mentionneRevolut(op),
      alors: { categorie: 'Voyages', type: 'depense' },
    },
    {
      id: 'voyage-reservation',
      badge: 'Réservation voyage',
      // Réservations (souvent faites avant le départ). Le voyage concerné
      // se choisit dans le tableau des opérations.
      si: (op, c) => op.debit && REGLES.motsReservation.some(m => c.contientMot(op.simple + ' ' + op.libelle, m)),
      alors: { categorie: 'Voyages', type: 'depense' },
    },

    /* ---- 4. Revolut --------------------------------------------------- */
    {
      id: 'revolut-sortant',
      badge: 'Revolut → Voyages',
      // Rechargement CB Revolut ou virement sortant vers Revolut.
      si: (op, c) => op.debit && (c.commencePar(op.simple, 'REVOLUT') || c.contient(op.libelle, 'REVOLUT')),
      alors: { categorie: 'Voyages', type: 'depense' },
    },
    {
      id: 'revolut-entrant-moi',
      badge: 'Retour Revolut (moi)',
      // Virement reçu « Envoye depuis Revolut » et émis par moi :
      // vient en déduction des Voyages.
      si: (op, c) => op.credit && c.contient(op.infos, 'ENVOYE DEPUIS REVOLUT') && c.estMoi(op.simple) !== false,
      alors: { categorie: 'Voyages', type: 'depense' },
    },
    {
      id: 'revolut-entrant-ami',
      badge: 'Revolut (ami)',
      // Même chose mais émis par quelqu'un d'autre.
      si: (op, c) => op.credit && c.contient(op.infos, 'ENVOYE DEPUIS REVOLUT'),
      alors: { categorie: 'Entre amis', type: 'depense' },
    },

    /* ---- 5. Le reste -------------------------------------------------- */
    {
      id: 'salaire',
      badge: 'Salaire',
      // Paie de l'employeur.
      si: (op, c) => op.credit && c.contient(op.simple + ' ' + op.libelle, c.employeur) && c.contient(op.infos, 'PAIE DU MOIS'),
      alors: { categorie: 'Revenus / Salaire', type: 'revenu' },
    },
    {
      id: 'frais-pro',
      badge: 'Frais pro',
      // Remboursement de frais pro avancés : déduit des dépenses
      // (affiché comme une ligne négative « Frais pro remboursés »).
      si: (op, c) => c.contient(op.simple + ' ' + op.libelle, c.employeur) && c.contient(op.infos, 'REMB FRAIS PRO'),
      alors: { categorie: 'Frais pro remboursés', type: 'depense' },
    },
    {
      id: 'remb-sante',
      badge: 'Remb. santé',
      // Remboursements de soins : déduits de Santé.
      si: (op, c) => op.credit && (c.contient(op.sousCat, 'REMBOURSEMENTS DE SOINS')
        || REGLES.organismesSante.some(m => c.contient(op.simple, m))),
      alors: { categorie: 'Santé', type: 'depense' },
    },
    {
      id: 'remb-carte',
      badge: 'Remb. carte',
      // Crédit sur carte bancaire = remboursement d'un commerçant :
      // déduit de la catégorie du dernier achat chez ce commerçant.
      si: (op) => op.credit && op.type.startsWith('CARTE'),
      alors: (op, c) => ({ categorie: c.categorieDernierAchat(op) || 'Autres', type: 'depense' }),
    },
    {
      id: 'wero',
      badge: 'Wero',
      // Envois Wero.
      si: (op, c) => c.contient(op.simple + ' ' + op.libelle, 'WERO'),
      alors: { categorie: 'Entre amis', type: 'depense' },
    },
    {
      id: 'particulier',
      badge: 'Virement particulier',
      // Virement (émis ou reçu) non catégorisé par la banque, vers ou
      // depuis quelqu'un qui n'est pas une entreprise.
      si: (op, c) => c.estVirement(op) && c.commencePar(op.cat, 'A CATEGORISER') && !c.estEntreprise(op.simple),
      alors: { categorie: 'Entre amis', type: 'depense' },
    },
    // Cotisation bancaire + remise le même jour : rien à faire, les deux
    // restent dans « Banque et assurances » et le net fait 0.
    {
      id: 'a-categoriser',
      badge: 'À catégoriser → Autres',
      // Tout ce que la banque n'a pas catégorisé.
      si: (op, c) => c.commencePar(op.cat, 'A CATEGORISER'),
      alors: { categorie: 'Autres', type: 'depense' },
    },
  ],

  // Catégories de la banque considérées comme des revenus.
  categoriesRevenus: ["REVENUS ET RENTREES D'ARGENT"],
};
