# Site de Michael Binda — mode d'emploi

## Ce que contient ce dossier

| Élément | Rôle |
|---|---|
| `config.json` | Vos réglages : adresse du site, téléphone, communes, adresse de réception des leads |
| `scripts/sync.py` | Lit votre page WeInvest et met à jour `data/biens.json` |
| `scripts/dvf.py` | Calcule les prix réels au m² par commune (données publiques DVF) |
| `scripts/build.py` | Fabrique le site dans `dist/` |
| `src/assets/` | Apparence (`style.css`), animations et estimation (`.js`), votre photo (`michael.jpg` en haute définition pour les visuels, `michael-web.jpg` allégée pour le site), logos et police We Invest (`.woff2` pour le site, `.ttf` pour les visuels) |
| `google/Code.gs` | Reçoit les leads : Google Sheet + e-mails |
| `.github/workflows/site.yml` | Relance tout, toutes les heures, automatiquement |

## Mise en ligne, dans l'ordre

1. **Réception des leads.** Créez une feuille Google Sheets. Menu *Extensions > Apps Script*, collez le contenu de
   `google/Code.gs`, puis *Déployer > Nouveau déploiement > Application Web* (exécuter en tant que « Moi », accès
   « Tout le monde »). Copiez l'adresse obtenue dans `config.json`, ligne `lead_endpoint`.
2. **Nom de domaine.** Achetez-le (par exemple chez OVH, environ 10 € par an) et inscrivez-le dans `config.json`, ligne `site_url`.
3. **Hébergement.** Créez un compte GitHub et un dépôt, envoyez-y ce dossier, puis dans *Settings > Pages* choisissez
   la source « GitHub Actions » et ajoutez votre nom de domaine. La mise à jour horaire démarre seule.
4. **Mentions légales.** Complétez le nom de l'hébergeur dans `scripts/build.py` (cherchez « À compléter »).
5. **Google.** Dans votre fiche Google Business Profile, renseignez l'adresse du site. Dans Google Search Console,
   ajoutez le site et soumettez `sitemap.xml`. Copiez votre lien « Laisser un avis » dans `config.json`, ligne `google_avis_url`.

## Au quotidien

Rien à faire : un nouveau bien sur votre page WeInvest apparaît sur le site dans l'heure. Si la lecture de la page
échoue, le site garde les dernières annonces valides et GitHub vous envoie un e-mail d'alerte.

Pour voir le site sur votre ordinateur : `python3 scripts/sync.py`, puis `python3 scripts/build.py`,
puis `python3 -m http.server 4173 --directory dist` et ouvrez http://localhost:4173.

## Référencement et partage LinkedIn

- Chaque page a son titre, sa description, ses balises Open Graph (aperçu LinkedIn, Facebook, WhatsApp) et ses données
  structurées schema.org (RealEstateAgent, fil d'Ariane, annonces, FAQ). `sitemap.xml` et `robots.txt` sont produits par `scripts/build.py`.
- L'image d'aperçu par défaut est `src/assets/partage-site.jpg` (1200 × 630). Pour la régénérer après un changement de
  téléphone ou de photo : `python3 scripts/visuel_partage.py .` (nécessite Pillow).
- Ajoutez vos profils publics (LinkedIn, Facebook, fiche Google…) dans `config.json`, ligne `profils`, par exemple
  `"profils": ["https://www.linkedin.com/in/votre-profil"]` : Google relie alors ces profils au site.
- Pour vérifier l'aperçu d'une page sur LinkedIn : https://www.linkedin.com/post-inspector/

## Régler l'estimation

Les coefficients (état, DPE, garage, extérieur, largeur de la fourchette) sont en tête de `src/assets/estimation.js`.
Ce sont des hypothèses de départ : ajustez-les selon votre connaissance du terrain.

## Mesure des conversions (formulaire d'estimation et autres demandes)

Le site mesure les demandes **sans aucun traceur** : pas de cookie, pas de pixel Facebook, pas de Google Analytics.
Chaque demande envoyée arrive simplement dans la feuille « Leads » avec sa provenance. Aucun bandeau cookies n'est nécessaire.

**L'événement de conversion**, c'est l'envoi du formulaire : une ligne `estimation` quand la personne obtient sa fourchette,
puis une ligne `rendez-vous` si elle demande à être rappelée. Les autres formulaires (contact, visite, vente) suivent le même principe.

Colonnes ajoutées en fin de ligne dans « Leads » (créées automatiquement à la première demande après la mise à jour du script) :

| Colonne | Contenu | Exemple |
|---|---|---|
| `page` | Page d'où le formulaire a été envoyé | `/estimation/` |
| `page_entree` | Première page vue pendant la visite | `/estimation-immobiliere-gorcy/` |
| `source` | D'où vient la personne : `?src=` ou `utm_source` du lien, sinon déduit (`fbclid` → facebook, `gclid` → google-ads, site précédent), sinon `direct` | `facebook` |
| `support` | `utm_medium` du lien | `paid` |
| `campagne` | `utm_campaign` du lien | `estimation-decembre` |
| `referent` | Nom de domaine du site précédent (jamais l'adresse complète) | `m.facebook.com` |

**Pour bien distinguer vos publicités**, ajoutez des paramètres à vos liens, par exemple :
`https://michaelbinda-immobilier.fr/estimation/?utm_source=facebook&utm_medium=paid&utm_campaign=estimation-decembre`
(sur un flyer ou un QR code : `?src=flyer-gorcy`).

**Tableau de bord** : dans Apps Script, lancez `rapportConversions` (ou ajoutez un déclencheur hebdomadaire).
L'onglet « Conversions » affiche le nombre d'estimations et de rappels demandés par source et campagne (30 derniers jours et total),
et les pages d'entrée qui amènent des estimations.

**RGPD.** La provenance reste dans l'onglet du navigateur (stockage de session, effacé à sa fermeture). Elle n'est envoyée
qu'avec une demande que la personne choisit d'envoyer, après avoir coché la case de consentement, dont le texte le mentionne.
La politique de confidentialité l'explique. Pour une mesure de toute l'audience (visites sans demande) ou un pixel Facebook,
il faudrait un bandeau de consentement : le site émet l'événement `lead:envoye` dans la page pour qu'un tel outil puisse s'y brancher plus tard, uniquement après accord.

**Après la mise à jour**, recollez `google/Code.gs` dans Apps Script puis *Déployer > Gérer les déploiements > Modifier > Nouvelle version* (l'adresse ne change pas).

## Relances automatiques des demandes d'estimation

Le script `google/Code.gs` relance par e-mail les demandes d'estimation (et de vente ou de rappel) restées sans suite :
une première fois 3 jours après la demande, une dernière fois 10 jours après. Les mails partent du lundi au vendredi,
entre 9 h et 10 h (heure de Paris), jamais le week-end ni un jour férié (une relance due ce jour-là part le jour ouvré suivant).

Une personne n'est **pas** relancée si :

- le statut d'une de ses lignes dans l'onglet *Leads* est autre chose que vide, « Nouveau » ou « Injoignable »
  (par exemple « RDV fixé », « Mandat », « Perdu ») : changez le statut après votre appel ;
- elle vous a écrit par e-mail depuis sa demande (le script regarde votre boîte Gmail) ;
- elle a cliqué sur le lien « Pour ne plus recevoir de relance » en bas du mail : son statut passe à « Désinscrit ».

**Mise en place, après avoir collé la nouvelle version de `Code.gs`** :

1. *Déployer > Gérer les déploiements > Modifier > Nouvelle version* (l'adresse ne change pas ; c'est nécessaire pour le lien de désinscription).
2. Dans l'éditeur, choisissez la fonction `installerRelances` puis *Exécuter*, et acceptez les autorisations (Gmail en lecture est nouveau).
   Elle remplace l'ancien déclencheur par un déclencheur quotidien à 9 h, heure de Paris.

**Vérifier sans rien envoyer** : exécutez `apercuRelances`, puis ouvrez le *Journal d'exécution* : il liste les relances qui partiraient aujourd'hui.
`essaiRelances` envoie ces mêmes relances à vous-même seulement. Aucune des deux n'écrit dans la feuille.

**Tests automatiques** (sans Google, sur votre ordinateur) : `node --test google/tests/*.test.js`.
