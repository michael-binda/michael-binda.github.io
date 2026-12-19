# Site de Michael Binda — mode d'emploi

## Ce que contient ce dossier

| Élément | Rôle |
|---|---|
| `config.json` | Vos réglages : adresse du site, téléphone, communes, adresse de réception des leads |
| `scripts/sync.py` | Lit votre page WeInvest et met à jour `data/biens.json` |
| `scripts/dvf.py` | Calcule les prix réels au m² par commune (données publiques DVF) |
| `scripts/build.py` | Fabrique le site dans `dist/` |
| `src/assets/` | Apparence (`style.css`), animations et estimation (`.js`), votre photo (`michael.jpg`), logos et police We Invest |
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
