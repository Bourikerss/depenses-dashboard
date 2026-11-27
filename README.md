# Mes dépenses

Tableau de bord de dépenses personnelles, en page web statique. **Le site est vide** : tu y charges ton relevé bancaire depuis ton navigateur, et tout le calcul se fait sur ton ordinateur. Rien n'est envoyé à un serveur, il n'y a ni traceur ni statistiques de visite.

## 1. Exporter ton relevé depuis la banque

1. Connecte-toi à ton espace client sur le site web de ta banque (l'appli mobile ne permet souvent pas l'export).
2. Ouvre le compte courant, puis cherche **Télécharger**, **Exporter** ou **Historique des opérations**.
3. Choisis le format **Excel (.xlsx)** ou **CSV**, et la période la plus longue possible.
4. Enregistre le fichier sur ton ordinateur, **hors du dossier de ce projet**. Il ne doit pas être commité. Le `.gitignore` bloque de toute façon les `.csv` et `.xlsx`.

Formats reconnus automatiquement :
- `.xlsx` ou `.csv` ;
- séparateur `;`, `,` ou tabulation ;
- encodage UTF-8 ou Latin-1 ;
- dates JJ/MM/AAAA ou dates Excel ;
- soit une colonne « Montant » signée, soit des colonnes « Débit » et « Crédit » ;
- lignes d'introduction avant l'en-tête.

Si la colonne « Categorie » de la banque est présente, elle sert de base.

## 2. Utiliser le tableau de bord

- Ouvre le site, puis glisse ton fichier dans la page ou clique sur **Importer un relevé**.
- Tu peux importer plusieurs fichiers, par exemple plusieurs exports qui se chevauchent. Les doublons entre fichiers sont retirés. Deux opérations identiques dans un même fichier sont conservées.
- **Réglages** : indique deux informations, qui restent dans ton navigateur et n'apparaissent jamais dans le dépôt :
  - ton nom tel qu'il apparaît sur tes virements, pour distinguer tes propres retours depuis Revolut (déduits des Voyages) de ceux d'amis (« Entre amis ») ;
  - ton employeur, pour reconnaître ton salaire et tes remboursements de frais pro.
- Dans le tableau des opérations, change la catégorie d'une ligne avec le menu déroulant. Ce choix est gardé dans le navigateur, et le badge bleu indique quelle règle a classé chaque opération.
- Les données restent dans le `localStorage` du navigateur. Le bouton **Effacer mes données** supprime tout.
- Pour essayer sans tes données, clique sur **Essayer avec des données fictives**, ou glisse `exemple-anonyme.xlsx`.

En local, ouvre simplement `index.html`. Pour que le bouton d'exemple fonctionne, lance plutôt `python3 -m http.server` puis ouvre http://localhost:8000.

### Le groupe Épargne

L'épargne n'est ni une dépense ni un revenu. Elle n'entre dans aucun calcul de dépenses : chiffres clés, graphique par mois, donut, top commerçants et abonnements.

- **Versement** : un libellé contenant LIVRET, LDDS, LEP, PEA, TRADE REPUBLIC, XTB ou ASSURANCE VIE (mot entier : « PEAGE » ne compte pas), ou un virement vers ton propre nom.
- **Retour** : « VIR. VERS COMPTE CHEQUE » en crédit, un virement reçu de ton propre nom, ou un des mots ci-dessus en crédit.
- **Chiffres clés** : « Épargné sur la période » (versements − retours) et « Taux d'épargne » (épargne nette / revenus).
- Les mots se modifient dans `motsEpargne`, dans `js/rules.js`. Les virements à ton nom ne sont reconnus qu'une fois ton nom indiqué dans les Réglages.

## 3. Modifier les règles de catégorie

Tout est dans [`js/rules.js`](js/rules.js) :

- `ordre` : les règles, testées dans l'ordre. La première qui correspond gagne. Chaque règle a :
  - un `badge`, le texte affiché dans le tableau ;
  - une condition `si(op, c)` ;
  - un résultat `alors: { categorie, type }`.
- `type` vaut :
  - `'depense'` : un crédit dans cette catégorie vient en déduction (remboursements santé, retours Revolut, frais pro remboursés…) ;
  - `'revenu'` ;
  - `'epargne'` : groupe Épargne ;
  - `'exclu'` : ni dépense ni revenu (ignoré partout).
- Les textes sont comparés en majuscules et sans accents. Écris donc `'ENVOYE DEPUIS REVOLUT'`, pas « Envoyé depuis Revolut ».
- `motsEpargne`, `marqueursEntreprise`, `organismesSante`, `libelles` et `motsClesSecours` sont de simples listes à compléter.

Exemple de règle supplémentaire, à placer dans `ordre` avant `'a-categoriser'` :

```js
{
  id: 'tabac',
  badge: 'Tabac',
  si: (op, c) => c.contient(op.simple, 'TABAC'),
  alors: { categorie: 'Loisirs et sorties', type: 'depense' },
},
```

Après modification, recharge la page. Tes recatégorisations manuelles restent prioritaires.

## Confidentialité

- Une règle de sécurité dans la page (Content-Security-Policy) interdit toute connexion vers un autre site. Seuls Chart.js et SheetJS sont chargés depuis leur CDN, en version figée et avec un contrôle d'intégrité (SRI).
- Aucune donnée bancaire n'est stockée dans ce dépôt. Seul `exemple-anonyme.xlsx` (données fictives) y figure.
