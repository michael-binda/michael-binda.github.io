/**
 * Réception des demandes du site (estimations, contacts, visites).
 * À coller dans Extensions > Apps Script d'une feuille Google Sheets, puis
 * Déployer > Nouveau déploiement > Application Web > Exécuter en tant que "Moi",
 * accès "Tout le monde". L'adresse obtenue va dans config.json (lead_endpoint).
 *
 * Chaque demande : une ligne dans l'onglet "Leads", un e-mail pour vous,
 * un e-mail de confirmation pour la personne.
 */
var NOM = 'Michael Binda';
var TELEPHONE = '07 68 63 23 51';
var COLONNES = ['date', 'type', 'prenom', 'nom', 'tel', 'email', 'adresse', 'ville', 'code_postal', 'bien',
  'surface', 'pieces', 'terrain', 'etat', 'dpe', 'garage', 'exterieur', 'constructible', 'delai', 'proprietaire',
  'estimation_basse', 'estimation_haute', 'creneau', 'commune', 'bien_url', 'message', 'consentement', 'page'];
var TITRES = {
  'estimation': 'Estimation en ligne', 'rendez-vous': 'DEMANDE DE RAPPEL après estimation', 'visite': 'Demande de visite',
  'vente': 'Projet de vente', 'contact': 'Message de contact', 'estimation-commune': 'Demande d’estimation sur place'
};

function doPost(e) {
  var d = JSON.parse(e.postData.contents);
  if (!d.tel && !d.email) return reponse('ignoré');

  var classeur = SpreadsheetApp.getActiveSpreadsheet();
  var feuille = classeur.getSheetByName('Leads') || classeur.insertSheet('Leads');
  if (feuille.getLastRow() === 0) { feuille.appendRow(COLONNES); feuille.setFrozenRows(1); }
  feuille.appendRow(COLONNES.map(function (c) {
    var v = d[c] === undefined ? '' : String(d[c]);
    return /^[=+\-@]/.test(v) ? "'" + v : v;   // empêche l'exécution de formules
  }));

  var titre = TITRES[d.type] || d.type;
  var lignes = COLONNES.filter(function (c) { return d[c]; }).map(function (c) { return c + ' : ' + d[c]; });
  var fourchette = d.estimation_basse ? ' — ' + euros(d.estimation_basse) + ' à ' + euros(d.estimation_haute) : '';
  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),
    replyTo: d.email || undefined,
    subject: '🏠 ' + titre + ' : ' + (d.prenom || '') + ' ' + (d.nom || '') + (d.ville ? ' (' + d.ville + ')' : '') + fourchette,
    body: lignes.join('\n')
  });

  if (d.email && d.type !== 'rendez-vous') {
    var corps = 'Bonjour ' + (d.prenom || '') + ',\n\nJ’ai bien reçu votre demande et je vous rappelle sous 24 h ouvrées.\n';
    if (d.estimation_basse) {
      corps += '\nVotre première estimation : entre ' + euros(d.estimation_basse) + ' et ' + euros(d.estimation_haute) + '.\n' +
        'Cette fourchette est indicative : elle s’appuie sur les ventes réelles de votre commune, mais seule une visite ' +
        'permet de fixer le bon prix. Je vous propose de l’affiner gratuitement chez vous.\n';
    }
    corps += '\nÀ très bientôt,\n' + NOM + '\nConseiller en immobilier We Invest\n' + TELEPHONE;
    MailApp.sendEmail({ to: d.email, subject: 'Votre demande a bien été reçue — ' + NOM, body: corps, name: NOM });
  }
  return reponse('ok');
}

function euros(n) { return Number(n).toLocaleString('fr-FR') + ' €'; }
function reponse(t) { return ContentService.createTextOutput(t); }
