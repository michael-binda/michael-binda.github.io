/**
 * Réception des demandes du site (estimations, contacts, visites).
 * À coller dans Extensions > Apps Script d'une feuille Google Sheets, puis
 * Déployer > Gérer les déploiements > Modifier > Nouvelle version (l'adresse ne change pas).
 * Première installation : Déployer > Nouveau déploiement > Application Web > Exécuter en tant que "Moi",
 * accès "Tout le monde". L'adresse obtenue va dans config.json (lead_endpoint).
 *
 * Chaque demande : une ligne dans l'onglet "Leads", un e-mail pour vous (avec la réponse envoyée),
 * et une réponse adaptée pour la personne (délai du projet, situation, type de bien, DPE…).
 */
var NOM = 'Michael Binda';
var TELEPHONE = '07 68 63 23 51';
var SITE = 'https://michaelbinda-immobilier.fr';
var COLONNES = ['date', 'type', 'prenom', 'nom', 'tel', 'email', 'adresse', 'ville', 'code_postal', 'bien',
  'surface', 'pieces', 'terrain', 'etat', 'dpe', 'garage', 'exterieur', 'constructible', 'delai', 'proprietaire',
  'estimation_basse', 'estimation_haute', 'creneau', 'commune', 'bien_url', 'message', 'consentement', 'page',
  'statut', 'relance_1', 'relance_2',
  // Suivi des conversions (ajoutées en fin de ligne pour ne pas décaler les colonnes existantes)
  'source', 'support', 'campagne', 'page_entree', 'referent'];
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
  else completerEntetes(feuille);
  var deja = demandesRecentes(feuille, d.email);
  feuille.appendRow(COLONNES.map(function (c) {
    var v = d[c] === undefined ? '' : String(d[c]);
    if (c === 'tel' && v) return "'" + v;           // garde le 0 du numéro
    if (c === 'statut') return 'Nouveau';
    return /^[=+\-@]/.test(v) ? "'" + v : v;        // empêche l'exécution de formules
  }));

  var client = (d.email && d.type !== 'test-interne') ? reponseClient(d, deja) : null;
  if (client) MailApp.sendEmail({ to: d.email, subject: client.sujet, body: client.corps, htmlBody: enHtml(client.corps), name: NOM });

  var titre = TITRES[d.type] || d.type;
  var lignes = COLONNES.filter(function (c) { return d[c]; }).map(function (c) { return c + ' : ' + d[c]; });
  var fourchette = d.estimation_basse ? ' — ' + euros(d.estimation_basse) + ' à ' + euros(d.estimation_haute) : '';
  var urgent = d.delai === 'Dès que possible' || d.type === 'rendez-vous' || d.type === 'visite';
  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),
    replyTo: d.email || undefined,
    subject: (urgent ? '🔥 ' : '🏠 ') + titre + ' : ' + (d.prenom || '') + ' ' + (d.nom || '') +
      (d.ville ? ' (' + d.ville + ')' : '') + fourchette,
    body: conseilPourMoi(d, deja) + '\n\n' + lignes.join('\n') +
      (client ? '\n\n———— Réponse automatique envoyée à ' + d.email + ' ————\nObjet : ' + client.sujet + '\n\n' + client.corps
              : '\n\n(Aucune réponse automatique : pas d’adresse e-mail.)')
  });
  return reponse('ok');
}

/* ---------- Réponse adaptée pour la personne ---------- */
function reponseClient(d, deja) {
  var p = [];
  var bonjour = 'Bonjour ' + (d.prenom ? d.prenom.trim() : '') + ',';
  var rappel = d.creneau ? d.creneau.charAt(0).toLowerCase() + d.creneau.slice(1) : 'sous 24 h ouvrées';

  if (d.type === 'estimation') {
    var bien = { maison: 'votre maison', appartement: 'votre appartement', terrain: 'votre terrain' }[d.bien] || 'votre bien';
    p.push('Merci pour votre demande d’estimation pour ' + bien + (d.ville ? ' à ' + d.ville : '') +
      (d.surface && d.bien !== 'terrain' ? ' (' + d.surface + ' m²)' : '') + '.');
    if (deja > 0) p.push('J’ai bien vu vos ' + (deja + 1) + ' demandes : nous ferons le point sur l’ensemble lors de mon appel.');
    if (d.estimation_basse) {
      p.push('Votre première fourchette : entre ' + euros(d.estimation_basse) + ' et ' + euros(d.estimation_haute) + '.\n' +
        'Elle s’appuie sur les ventes réellement conclues dans votre secteur. C’est une première indication : ' +
        'seule une visite permet de fixer le bon prix.');
      var ecart = (Number(d.estimation_haute) - Number(d.estimation_basse)) / Number(d.estimation_basse);
      if (ecart > 0.25) p.push('La fourchette est assez large : ce que le formulaire ne voit pas (travaux réalisés, exposition, ' +
        'vue, qualité des finitions…) fera la différence. C’est justement ce que je regarde lors d’une visite.');
    }
    if (d.proprietaire === 'Héritier ou membre de la famille') {
      p.push('Dans le cadre d’une succession, je peux aussi vous accompagner sur les démarches : échanges avec le notaire, ' +
        'accord entre les héritiers, préparation du bien avant la mise en vente.');
    } else if (d.proprietaire === 'Futur acquéreur') {
      p.push('Vous envisagez d’acheter ce bien : je peux vous aider à vérifier que le prix demandé correspond au marché, ' +
        'et vous envoyer les biens comparables que j’ai en vente.');
    }
    if (d.bien === 'maison' && (d.dpe === 'fg' || d.dpe === 'e')) {
      p.push('Votre maison est classée ' + (d.dpe === 'e' ? 'E' : 'F ou G') + ' au DPE : dans ce cas, un audit énergétique ' +
        'est obligatoire pour la mettre en vente. Je vous explique comment l’obtenir simplement.');
    }
    if (d.etat === 'renover') p.push('Un bien à rénover se vend aussi très bien : beaucoup d’acheteurs cherchent justement ' +
      'un bien à leur goût. Tout se joue sur le bon prix de départ.');
    p.push({
      'Dès que possible': 'Vous souhaitez vendre rapidement : je vous appelle ' + rappel + ' pour fixer une visite dans les prochains jours. ' +
        'Un prix juste dès la mise en vente, c’est ce qui fait gagner le plus de temps.',
      'Dans les 6 mois': 'Votre projet est prévu dans les prochains mois : c’est le bon moment pour préparer la vente ' +
        '(diagnostics, documents, petits travaux qui valent le coup). Je vous appelle ' + rappel + ' pour en parler.',
      'Dans plus de 6 mois': 'Votre projet est encore lointain, rien ne presse. Je peux passer affiner l’estimation gratuitement ' +
        'et sans engagement, puis vous tenir au courant de l’évolution des prix dans votre secteur.',
      'Je me renseigne': 'Vous vous renseignez, et c’est une très bonne démarche. Si vous le souhaitez, je peux passer ' +
        'affiner ce chiffre gratuitement, sans aucun engagement de votre part.'
    }[d.delai] || 'Je vous appelle ' + rappel + ' pour en parler et, si vous le souhaitez, passer affiner l’estimation gratuitement.');
    return { sujet: 'Votre estimation' + (d.ville ? ' à ' + d.ville : '') + ' — ' + NOM, corps: mettreEnForme(bonjour, p) };
  }

  if (d.type === 'rendez-vous') {
    p.push('C’est noté : je vous rappelle ' + rappel + (d.tel ? ' au ' + d.tel : '') + ' pour convenir d’une visite de votre bien.');
    p.push('Elle est gratuite et sans engagement, et dure en général une petite heure.');
    return { sujet: 'C’est noté, je vous rappelle — ' + NOM, corps: mettreEnForme(bonjour, p) };
  }

  if (d.type === 'visite') {
    p.push('Merci pour votre intérêt' + (d.bien_url ? ' pour ce bien :\n' + d.bien_url : '.'));
    p.push('Je vous recontacte sous 24 h ouvrées pour organiser la visite.');
    p.push('Pour gagner du temps, préparez si possible une simulation de financement ou un accord de principe de votre banque : ' +
      'c’est souvent demandé par les vendeurs, et cela rend votre offre plus solide.');
    return { sujet: 'Votre demande de visite — ' + NOM, corps: mettreEnForme(bonjour, p) };
  }

  if (d.type === 'vente' || d.type === 'estimation-commune') {
    p.push('Merci pour votre message concernant votre projet de vente' + (d.commune || d.ville ? ' à ' + (d.commune || d.ville) : '') + '.');
    p.push('Je vous rappelle ' + rappel + ' pour en parler et convenir d’une estimation gratuite chez vous.');
    return { sujet: 'Votre projet de vente — ' + NOM, corps: mettreEnForme(bonjour, p) };
  }

  p.push('J’ai bien reçu votre message et je vous réponds sous 24 h ouvrées.');
  return { sujet: 'Votre message a bien été reçu — ' + NOM, corps: mettreEnForme(bonjour, p) };
}

function mettreEnForme(bonjour, paragraphes) {
  return bonjour + '\n\n' + paragraphes.join('\n\n') +
    '\n\nVous pouvez aussi me joindre directement au ' + TELEPHONE + '.' +
    '\n\nCordialement,\nMichael\n\n' + NOM + ' — Conseiller en immobilier We Invest\n' + TELEPHONE + '\n' + SITE;
}

/* Signature habituelle de Gmail (carte We Invest + bannière). */
var SIGNATURE_HTML =
  '<p style="margin:0 0 25px;line-height:1.8;color:#000;font-family:sans-serif;font-size:14px">Cordialement,<br>Michael</p>' +
  '<p style="margin:0 0 25px"><a href="https://card.weinvest.fr/weinvest/michael.binda" target="_blank" style="text-decoration:none;border:0">' +
  '<img src="https://card.weinvest.fr/cdn/mail/ca1f52c1ff4a1c6592cb9ef916ba8641.png?v=1782836429" width="450" alt="Michael Binda" style="display:block;width:450px;height:auto;border:0"></a></p>' +
  '<p style="margin:0 0 25px"><a href="https://card.weinvest.fr/special/weinvest/michael.binda" target="_blank" style="text-decoration:none;border:0">' +
  '<img src="https://card.weinvest.fr/cdn/mail/bann-ca1f52c1ff4a1c6592cb9ef916ba8641.png?v=1782836429" width="450" alt="We Invest" style="display:block;width:450px;height:auto;border:0"></a></p>';

/* Version mise en page du mail : même texte, avec la signature habituelle à la place de la signature texte. */
function enHtml(corps) {
  var texte = corps.split('\n\nCordialement,')[0];
  var echappe = texte.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/(https?:\/\/[^\s]+)/g, '<a href="$1">$1</a>');
  return '<div style="font-family:sans-serif;font-size:14px;line-height:1.6;color:#000">' +
    echappe.split('\n\n').map(function (b) { return '<p style="margin:0 0 14px">' + b.replace(/\n/g, '<br>') + '</p>'; }).join('') +
    '</div>' + SIGNATURE_HTML;
}

/* ---------- Note pour vous en tête du mail ---------- */
function conseilPourMoi(d, deja) {
  var n = [];
  if (d.delai === 'Dès que possible') n.push('Projet URGENT : à rappeler en priorité.');
  if (d.type === 'rendez-vous') n.push('La personne demande à être rappelée' + (d.creneau ? ' (' + d.creneau.toLowerCase() + ')' : '') + '.');
  if (d.proprietaire === 'Héritier ou membre de la famille') n.push('Succession : prévoir notaire et accord des héritiers.');
  if (d.proprietaire === 'Futur acquéreur') n.push('C’est un acheteur, pas un vendeur.');
  if (deja > 0) n.push('Déjà ' + deja + ' autre(s) demande(s) avec cet e-mail cette semaine.');
  if (d.delai === 'Je me renseigne' || d.delai === 'Dans plus de 6 mois') n.push('Projet lointain : relance douce, proposer une visite sans engagement.');
  if (RELANCE_TYPES.indexOf(d.type) >= 0 && d.email) n.push('Après votre appel, changez le statut dans « Leads site » : les relances automatiques s’arrêtent.');
  return n.length ? '👉 ' + n.join('\n👉 ') : '👉 Demande standard.';
}

/* Ajoute dans la ligne d'en-tête les colonnes nouvelles (ex. source, campagne) sans toucher aux autres. */
function completerEntetes(feuille) {
  var largeur = Math.max(feuille.getLastColumn(), COLONNES.length);
  var entetes = feuille.getRange(1, 1, 1, largeur).getValues()[0];
  COLONNES.forEach(function (c, i) { if (!entetes[i]) feuille.getRange(1, i + 1).setValue(c); });
}

function demandesRecentes(feuille, email) {
  if (!email || feuille.getLastRow() < 2) return 0;
  var vals = feuille.getRange(2, 1, feuille.getLastRow() - 1, 6).getValues();
  var limite = Date.now() - 7 * 24 * 3600 * 1000;
  return vals.filter(function (r) {
    return String(r[5]).toLowerCase() === String(email).toLowerCase() && new Date(r[0]).getTime() > limite;
  }).length;
}

/* ---------- Relances automatiques ----------
 * Déclencheur quotidien (9 h) sur la fonction relances.
 * Relance 1 : 3 jours après la demande. Relance 2 : 10 jours après.
 * Seulement si le statut est vide, « Nouveau » ou « Injoignable », et jamais le week-end.
 */
var RELANCE_TYPES = ['estimation', 'estimation-commune', 'vente', 'rendez-vous'];
var STATUTS_A_RELANCER = ['', 'Nouveau', 'Injoignable'];

function relances() { return lancerRelances(false); }

function lancerRelances(simulation) {
  var jour = Number(Utilities.formatDate(new Date(), 'Europe/Paris', 'u'));
  if (!simulation && jour >= 6) return [];
  var feuille = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Leads');
  if (!feuille || feuille.getLastRow() < 2) return [];
  var vals = feuille.getRange(1, 1, feuille.getLastRow(), feuille.getLastColumn()).getValues();
  var col = {}; vals[0].forEach(function (t, i) { col[t] = i; });
  var maintenant = Date.now(), JOUR = 24 * 3600 * 1000;
  var faits = {}, envoyes = [];
  for (var i = 1; i < vals.length; i++) {
    var r = vals[i], email = String(r[col.email] || '').trim().toLowerCase();
    var date = new Date(r[col.date]).getTime();
    if (!email || isNaN(date) || faits[email]) continue;
    if (RELANCE_TYPES.indexOf(String(r[col.type])) < 0) continue;
    if (STATUTS_A_RELANCER.indexOf(String(r[col.statut] || '').trim()) < 0) continue;
    var age = (maintenant - date) / JOUR, n = 0;
    if (!r[col.relance_1] && age >= 3 && age < 9) n = 1;
    else if (!r[col.relance_2] && age >= 10 && age < 20) n = 2;
    if (!n) continue;
    var plusieurs = vals.filter(function (x, k) { return k > 0 && String(x[col.email] || '').trim().toLowerCase() === email; }).length > 1;
    var mail = texteRelance(n, r, col, plusieurs);
    faits[email] = true;
    envoyes.push(r[col.prenom] + ' ' + r[col.nom] + ' (' + email + ') : relance ' + n);
    if (simulation) { MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(), subject: '[ESSAI relance ' + n + '] ' + mail.sujet,
      body: mail.corps, htmlBody: enHtml(mail.corps), name: NOM }); continue; }
    MailApp.sendEmail({ to: email, subject: mail.sujet, body: mail.corps, htmlBody: enHtml(mail.corps), name: NOM });
    var cle = n === 1 ? 'relance_1' : 'relance_2';
    for (var j = 1; j < vals.length; j++) {
      if (String(vals[j][col.email] || '').trim().toLowerCase() === email) {
        feuille.getRange(j + 1, col[cle] + 1).setValue(Utilities.formatDate(new Date(), 'Europe/Paris', 'dd/MM/yyyy'));
      }
    }
  }
  if (envoyes.length && !simulation) MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(),
    subject: '📨 Relances envoyées aujourd’hui (' + envoyes.length + ')',
    body: envoyes.join('\n') + '\n\nPensez à mettre à jour le statut dans « Leads site » après vos appels.' });
  return envoyes;
}

function texteRelance(n, r, col, plusieurs) {
  var prenom = String(r[col.prenom] || '').trim();
  var bien = { maison: 'votre maison', appartement: 'votre appartement', terrain: 'votre terrain' }[r[col.bien]] || 'votre bien';
  var ville = r[col.ville] || r[col.commune] || '';
  var objet = plusieurs ? 'vos biens' : bien + (ville ? ' à ' + ville : '');
  var p = [];
  if (n === 1) {
    p.push('Je reviens vers vous au sujet de ' + (plusieurs ? 'vos demandes d’estimation pour vos biens' : 'votre demande d’estimation pour ' + objet) + '.');
    p.push('Avez-vous eu le temps de regarder la première fourchette ? Je serais ravi d’en parler avec vous et de répondre à vos questions : ' +
      'prix du marché dans votre secteur, délais de vente, démarches.');
    p.push('Le plus simple est de me dire quand vous êtes disponible, en répondant simplement à ce mail.');
    return { sujet: (plusieurs ? 'Vos estimations' : 'Votre estimation' + (ville ? ' à ' + ville : '')) + ' — ' + NOM, corps: mettreEnForme('Bonjour ' + prenom + ',', p) };
  }
  p.push('Je me permets une dernière relance concernant ' + objet + '.');
  p.push('Si vous le souhaitez, je peux passer voir le bien pour affiner l’estimation : c’est gratuit, sans engagement, ' +
    'et cela dure en général une petite heure. Vous repartez avec un prix argumenté, basé sur les ventes récentes autour de chez vous.');
  p.push('Si votre projet a changé ou n’est plus d’actualité, dites-le-moi simplement : je ne vous relancerai plus.');
  return { sujet: 'Une visite gratuite pour affiner votre estimation ? — ' + NOM, corps: mettreEnForme('Bonjour ' + prenom + ',', p) };
}

/* Essai depuis l'éditeur : montre les relances qui partiraient aujourd'hui, envoyées à vous-même uniquement. */
function essaiRelances() { Logger.log(lancerRelances(true)); }

/* ---------- Tableau des conversions ----------
 * Onglet « Conversions » : nombre de demandes par source et par type, sur les 30 derniers jours et au total.
 * À lancer depuis l'éditeur (Exécuter > rapportConversions), ou avec un déclencheur hebdomadaire.
 * Les demandes arrivées avant ce suivi apparaissent en « (avant suivi) ».
 */
function rapportConversions() {
  var classeur = SpreadsheetApp.getActiveSpreadsheet();
  var feuille = classeur.getSheetByName('Leads');
  if (!feuille || feuille.getLastRow() < 2) return;
  var vals = feuille.getRange(1, 1, feuille.getLastRow(), feuille.getLastColumn()).getValues();
  var col = {}; vals[0].forEach(function (t, i) { col[t] = i; });
  var types = ['estimation', 'rendez-vous', 'estimation-commune', 'vente', 'visite', 'contact'];
  var limite = Date.now() - 30 * 24 * 3600 * 1000, lignes = {}, pages = {};
  for (var i = 1; i < vals.length; i++) {
    var r = vals[i], type = String(r[col.type] || '');
    if (types.indexOf(type) < 0) continue;
    var source = col.source !== undefined && r[col.source] ? String(r[col.source]) : '(avant suivi)';
    var recent = new Date(r[col.date]).getTime() > limite;
    var cle = source + '|' + (col.campagne !== undefined ? String(r[col.campagne] || '') : '');
    var l = lignes[cle] = lignes[cle] || { total: {}, recent: {} };
    l.total[type] = (l.total[type] || 0) + 1;
    if (recent) l.recent[type] = (l.recent[type] || 0) + 1;
    if (type === 'estimation') {
      var pg = col.page_entree !== undefined && r[col.page_entree] ? String(r[col.page_entree]) : '(avant suivi)';
      pages[pg] = (pages[pg] || 0) + 1;
    }
  }
  var out = classeur.getSheetByName('Conversions') || classeur.insertSheet('Conversions');
  out.clear();
  var tableau = [['Source', 'Campagne', 'Estimations (30 j)', 'Rappels demandés (30 j)', 'Estimations (total)', 'Rappels demandés (total)', 'Autres demandes (total)']];
  Object.keys(lignes).sort(function (a, b) { return (lignes[b].total.estimation || 0) - (lignes[a].total.estimation || 0); }).forEach(function (k) {
    var l = lignes[k], parts = k.split('|'), autres = 0;
    Object.keys(l.total).forEach(function (t) { if (t !== 'estimation' && t !== 'rendez-vous') autres += l.total[t]; });
    tableau.push([parts[0], parts[1], l.recent.estimation || 0, l.recent['rendez-vous'] || 0, l.total.estimation || 0, l.total['rendez-vous'] || 0, autres]);
  });
  out.getRange(1, 1, tableau.length, tableau[0].length).setValues(tableau);
  var pg = [['Page d’entrée (estimations)', 'Estimations (total)']];
  Object.keys(pages).sort(function (a, b) { return pages[b] - pages[a]; }).forEach(function (p) { pg.push([p, pages[p]]); });
  out.getRange(tableau.length + 2, 1, pg.length, 2).setValues(pg);
  out.getRange(1, 1, 1, tableau[0].length).setFontWeight('bold');
  out.getRange(tableau.length + 2, 1, 1, 2).setFontWeight('bold');
  out.setFrozenRows(1);
  out.getRange(tableau.length + pg.length + 3, 1).setValue('Mis à jour le ' + Utilities.formatDate(new Date(), 'Europe/Paris', 'dd/MM/yyyy HH:mm'));
}

function euros(n) { return Number(n).toLocaleString('fr-FR') + ' €'; }
function reponse(t) { return ContentService.createTextOutput(t); }

/* Essai depuis l'éditeur : envoie à vous-même un exemple de réponse, sans rien écrire dans la feuille. */
function essaiReponse() {
  var moi = Session.getEffectiveUser().getEmail();
  var exemple = { type: 'estimation', prenom: 'Michael', email: moi, ville: 'Gorcy', bien: 'maison', surface: '150',
    estimation_basse: 250000, estimation_haute: 330000, delai: 'Dans les 6 mois', proprietaire: 'Héritier ou membre de la famille',
    dpe: 'fg', etat: 'rafraichir' };
  var r = reponseClient(exemple, 1);
  MailApp.sendEmail({ to: moi, subject: '[ESSAI] ' + r.sujet, body: r.corps, htmlBody: enHtml(r.corps), name: NOM });
}
