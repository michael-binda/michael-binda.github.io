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
  var morceaux = corps.split('\n\n—\nPour ne plus recevoir de relance : ');   // lien de désinscription éventuel
  var lien = morceaux[1] ? morceaux[1].trim() : '';
  var texte = morceaux[0].split('\n\nCordialement,')[0];
  var echappe = texte.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/(https?:\/\/[^\s]+)/g, '<a href="$1">$1</a>');
  return '<div style="font-family:sans-serif;font-size:14px;line-height:1.6;color:#000">' +
    echappe.split('\n\n').map(function (b) { return '<p style="margin:0 0 14px">' + b.replace(/\n/g, '<br>') + '</p>'; }).join('') +
    '</div>' + SIGNATURE_HTML +
    (lien ? '<p style="margin:0;font-family:sans-serif;font-size:12px;color:#666">Pour ne plus recevoir de relance : ' +
      '<a href="' + lien.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '" style="color:#666">cliquez ici</a>.</p>' : '');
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
 * Relance 1 : 3 jours (calendaires) après la demande. Relance 2 : 10 jours après.
 * Envoi seulement du lundi au vendredi, entre 9 h et 10 h (heure de Paris).
 * Une personne n'est jamais relancée si :
 *   - une de ses lignes (quel que soit le type) a un statut autre que vide, « Nouveau » ou « Injoignable »
 *     (« RDV fixé », « Mandat », « Perdu », « Désinscrit »…) : le lead est déjà avancé ou clos ;
 *   - elle vous a écrit par e-mail depuis sa demande (réponse à un mail, par exemple) ;
 *   - elle a cliqué sur le lien « ne plus recevoir de relance » (statut mis à « Désinscrit »).
 *
 * Installation (une seule fois) : exécutez installerRelances depuis l'éditeur.
 * Aperçu sans aucun envoi : exécutez apercuRelances, puis Affichage > Journaux.
 * Essai réel mais envoyé à vous-même : essaiRelances.
 */
var RELANCE_TYPES = ['estimation', 'estimation-commune', 'vente', 'rendez-vous'];
var STATUTS_A_RELANCER = ['', 'nouveau', 'injoignable'];
var STATUT_DESINSCRIT = 'Désinscrit';
var FUSEAU = 'Europe/Paris';
var HEURE_RELANCE = 9;                           // fenêtre d'envoi : 9 h à 10 h
var RELANCE_1 = { min: 3, max: 7 };              // jours après la demande (bornes incluses)
var RELANCE_2 = { min: 10, max: 19 };
var COLONNES_RELANCE = ['date', 'type', 'prenom', 'nom', 'email', 'statut', 'relance_1', 'relance_2'];
/* Adresse de l'application Web (la même que lead_endpoint dans config.json). */
var URL_APPLI = 'https://script.google.com/macros/s/AKfycbwJEr6x2mwWWAxPp9ahWD8MlBk2xOAHBitjRzgIyrNttZQLdODwthkvD89XcwbBrGOm5A/exec';

/* Fonction appelée par le déclencheur quotidien. */
function relances() { return lancerRelances('envoi'); }
/* Aperçu : rien n'est envoyé ni écrit dans la feuille, la liste s'affiche dans les journaux. */
function apercuRelances() { var l = lancerRelances('apercu'); Logger.log(l.length ? l.join('\n') : 'Aucune relance ne partirait.'); return l; }
/* Essai : les relances qui partiraient sont envoyées à vous-même, rien n'est écrit dans la feuille. */
function essaiRelances() { var l = lancerRelances('essai'); Logger.log(l.length ? l.join('\n') : 'Aucune relance ne partirait.'); return l; }

/* Crée (ou recrée) le déclencheur quotidien à 9 h, heure de Paris, quel que soit le fuseau du projet. */
function installerRelances() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'relances') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('relances').timeBased().everyDays(1).atHour(HEURE_RELANCE).inTimezone(FUSEAU).create();
  Logger.log('Déclencheur installé : relances, tous les jours entre 9 h et 10 h (Paris). Le week-end, rien ne part.');
}

function lancerRelances(mode) {
  var maintenant = new Date();
  if (mode === 'envoi' && !dansLaPlage(maintenant)) return [];
  var verrou = LockService.getScriptLock();
  if (!verrou.tryLock(1000)) return [];           // une autre exécution est en cours
  try {
    var feuille = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Leads');
    if (!feuille || feuille.getLastRow() < 2) return [];
    var vals = feuille.getRange(1, 1, feuille.getLastRow(), feuille.getLastColumn()).getValues();
    var col = colonnes(vals[0]);
    var manque = COLONNES_RELANCE.filter(function (c) { return col[c] === undefined; });
    if (manque.length) {
      var alerte = 'Relances suspendues : colonne(s) introuvable(s) dans l’onglet Leads : ' + manque.join(', ') + '.';
      if (mode === 'envoi') MailApp.sendEmail({ to: moi(), subject: '⚠️ Relances automatiques suspendues', body: alerte });
      throw new Error(alerte);
    }
    var plan = planifierRelances(vals, maintenant, function (email, depuis) { return aEcrit(email, depuis); });
    var lignes = [], echecs = [];
    plan.forEach(function (p) {
      var ligne = p.prenom + ' ' + p.nom + ' (' + p.email + ') : relance ' + p.n;
      if (mode === 'apercu') { lignes.push(ligne + ' — ' + p.mail.sujet); return; }
      try {
        var corps = p.mail.corps + piedDesinscription(p.email);
        MailApp.sendEmail({
          to: mode === 'essai' ? moi() : p.email,
          subject: (mode === 'essai' ? '[ESSAI relance ' + p.n + '] ' : '') + p.mail.sujet,
          body: corps, htmlBody: enHtml(corps), name: NOM
        });
      } catch (err) {
        echecs.push(ligne + ' — échec : ' + err.message);
        return;
      }
      lignes.push(ligne);
      if (mode === 'envoi') {
        var cle = p.n === 1 ? 'relance_1' : 'relance_2';
        var jour = Utilities.formatDate(maintenant, FUSEAU, 'dd/MM/yyyy');
        p.lignes.forEach(function (k) { feuille.getRange(k + 1, col[cle] + 1).setNumberFormat('@').setValue(jour); });
      }
    });
    if (mode === 'envoi' && (lignes.length || echecs.length)) MailApp.sendEmail({ to: moi(),
      subject: '📨 Relances envoyées aujourd’hui (' + lignes.length + ')' + (echecs.length ? ' — ' + echecs.length + ' échec(s)' : ''),
      body: lignes.join('\n') + (echecs.length ? '\n\nNon envoyées :\n' + echecs.join('\n') : '') +
        '\n\nPensez à mettre à jour le statut dans « Leads site » après vos appels.' });
    return lignes.concat(echecs);
  } finally {
    verrou.releaseLock();
  }
}

/* Du lundi au vendredi, hors jours fériés, entre 9 h et 10 h à Paris.
 * Une relance due un jour férié part le jour ouvré suivant (fenêtres RELANCE_1 et RELANCE_2). */
function dansLaPlage(date) {
  var jour = Number(Utilities.formatDate(date, FUSEAU, 'u'));   // 1 = lundi … 7 = dimanche
  var heure = Number(Utilities.formatDate(date, FUSEAU, 'H'));
  return jour >= 1 && jour <= 5 && heure === HEURE_RELANCE && !estFerie(jourParis(date));
}

/* Jours fériés français (AAAA-MM-JJ). Le secteur (Longwy) est en Meurthe-et-Moselle : le Vendredi saint et le 26 décembre,
 * fériés seulement en Moselle et en Alsace, y sont travaillés. Passer à true pour les ajouter. */
var FERIES_MOSELLE = false;
function estFerie(jour) { return joursFeries(Number(jour.slice(0, 4))).indexOf(jour) >= 0; }
function joursFeries(annee) {
  // Dimanche de Pâques (algorithme de Meeus / Jones / Butcher).
  var a = annee % 19, b = Math.floor(annee / 100), c = annee % 100, d = Math.floor(b / 4), e = b % 4;
  var f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  var i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  var paques = Date.UTC(annee, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
  var decale = function (n) { return new Date(paques + n * 86400000).toISOString().slice(0, 10); };
  var fixes = ['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25'].concat(FERIES_MOSELLE ? ['12-26'] : []);
  return fixes.map(function (j) { return annee + '-' + j; })
    .concat([decale(1), decale(39), decale(50)])            // lundi de Pâques, Ascension, lundi de Pentecôte
    .concat(FERIES_MOSELLE ? [decale(-2)] : []);           // Vendredi saint
}

/*
 * Cœur de la logique, sans aucun envoi ni écriture : renvoie la liste des relances à faire.
 * vals : contenu de l'onglet Leads (ligne d'en-tête comprise). aEcritFn(email, depuis) : la personne a-t-elle écrit depuis ?
 */
function planifierRelances(vals, maintenant, aEcritFn) {
  var col = colonnes(vals[0]);
  var parEmail = {}, ordre = [];
  for (var i = 1; i < vals.length; i++) {
    var email = normEmail(vals[i][col.email]);
    if (!email) continue;
    if (!parEmail[email]) { parEmail[email] = []; ordre.push(email); }
    parEmail[email].push(i);
  }
  var aujourdhui = jourParis(maintenant), plan = [];
  ordre.forEach(function (email) {
    var idx = parEmail[email];
    // Lead déjà avancé, clos ou désinscrit : une seule ligne suffit à tout arrêter.
    var bloque = idx.some(function (k) { return STATUTS_A_RELANCER.indexOf(normStatut(vals[k][col.statut])) < 0; });
    if (bloque) return;
    var demandes = idx.filter(function (k) {
      return RELANCE_TYPES.indexOf(String(vals[k][col.type]).trim()) >= 0 && !isNaN(dateDe(vals[k][col.date]));
    });
    if (!demandes.length) return;
    // On part de la demande la plus récente : une nouvelle demande relance un nouveau cycle.
    var ref = demandes.reduce(function (a, b) { return dateDe(vals[b][col.date]) >= dateDe(vals[a][col.date]) ? b : a; });
    var r = vals[ref], depuis = new Date(dateDe(r[col.date]));
    var age = ecartJours(jourParis(depuis), aujourdhui), n = 0;
    if (!rempli(r[col.relance_1]) && age >= RELANCE_1.min && age <= RELANCE_1.max) n = 1;
    else if (!rempli(r[col.relance_2]) && age >= RELANCE_2.min && age <= RELANCE_2.max) n = 2;
    if (!n) return;
    if (aEcritFn && aEcritFn(email, depuis)) return;   // elle a répondu : c'est à vous de jouer
    var plusieurs = demandes.length > 1;
    plan.push({
      email: email, n: n, ligne: ref, prenom: String(r[col.prenom] || '').trim(), nom: String(r[col.nom] || '').trim(),
      lignes: demandes,
      mail: texteRelance(n, r, col, plusieurs)
    });
  });
  return plan;
}

function colonnes(entete) { var c = {}; entete.forEach(function (t, i) { t = String(t).trim(); if (t && c[t] === undefined) c[t] = i; }); return c; }
function normEmail(v) { return String(v || '').trim().toLowerCase(); }
function normStatut(v) { return String(v || '').trim().toLowerCase(); }
function rempli(v) { return v !== '' && v !== null && v !== undefined && String(v).trim() !== ''; }
function dateDe(v) { return v instanceof Date ? v.getTime() : new Date(String(v)).getTime(); }
/* Date du jour à Paris, sous la forme AAAA-MM-JJ. */
function jourParis(date) { return Utilities.formatDate(date, FUSEAU, 'yyyy-MM-dd'); }
function ecartJours(de, a) { return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(de + 'T00:00:00Z')) / 86400000); }
function moi() { return Session.getEffectiveUser().getEmail(); }

/* La personne vous a-t-elle écrit depuis sa demande ? (recherche dans votre boîte Gmail) */
function aEcrit(email, depuis) {
  if (!/^[^\s"'()<>]+@[^\s"'()<>]+$/.test(email)) return false;
  return GmailApp.search('from:' + email + ' after:' + Math.floor(depuis.getTime() / 1000), 0, 1).length > 0;
}

function texteRelance(n, r, col, plusieurs) {
  var prenom = String(r[col.prenom] || '').trim();
  var bonjour = prenom ? 'Bonjour ' + prenom + ',' : 'Bonjour,';
  var bien = { maison: 'votre maison', appartement: 'votre appartement', terrain: 'votre terrain' }[r[col.bien]] || 'votre bien';
  var ville = String((col.ville !== undefined && r[col.ville]) || (col.commune !== undefined && r[col.commune]) || '').trim();
  var objet = plusieurs ? 'vos biens' : bien + (ville ? ' à ' + ville : '');
  var p = [];
  if (n === 1) {
    p.push('Je reviens vers vous au sujet de ' + (plusieurs ? 'vos demandes d’estimation pour vos biens' : 'votre demande d’estimation pour ' + objet) + '.');
    p.push('Avez-vous eu le temps de regarder la première fourchette ? Je serais ravi d’en parler avec vous et de répondre à vos questions : ' +
      'prix du marché dans votre secteur, délais de vente, démarches.');
    p.push('Le plus simple est de me dire quand vous êtes disponible, en répondant simplement à ce mail.');
    return { sujet: (plusieurs ? 'Vos estimations' : 'Votre estimation' + (ville ? ' à ' + ville : '')) + ' — ' + NOM, corps: mettreEnForme(bonjour, p) };
  }
  p.push('Je me permets une dernière relance concernant ' + objet + '.');
  p.push('Si vous le souhaitez, je peux passer voir le bien pour affiner l’estimation : c’est gratuit, sans engagement, ' +
    'et cela dure en général une petite heure. Vous repartez avec un prix argumenté, basé sur les ventes récentes autour de chez vous.');
  p.push('Si votre projet a changé ou n’est plus d’actualité, dites-le-moi simplement : je ne vous relancerai plus.');
  return { sujet: 'Une visite gratuite pour affiner votre estimation ? — ' + NOM, corps: mettreEnForme(bonjour, p) };
}

/* ---------- Désinscription des relances ---------- */
function cleDesinscription(email) {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('SECRET_DESINSCRIPTION');
  if (!secret) { secret = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('SECRET_DESINSCRIPTION', secret); }
  return Utilities.computeHmacSha256Signature(normEmail(email), secret)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('').slice(0, 32);
}

function lienDesinscription(email) {
  return URL_APPLI + '?stop=' + encodeURIComponent(normEmail(email)) + '&k=' + cleDesinscription(email);
}

function piedDesinscription(email) {
  return '\n\n—\nPour ne plus recevoir de relance : ' + lienDesinscription(email);
}

/* Page ouverte par le lien. Elle demande une confirmation par bouton : les antivirus de messagerie
 * qui « visitent » les liens ne désinscrivent donc personne par erreur. */
function doGet(e) {
  var email = normEmail(e && e.parameter && e.parameter.stop), k = String((e && e.parameter && e.parameter.k) || '');
  var valide = email && k === cleDesinscription(email);
  var html = valide
    ? '<p>Vous ne souhaitez plus recevoir de relance de ma part concernant votre demande ?</p>' +
      '<button id="b">Confirmer</button><p id="r"></p><script>document.getElementById("b").addEventListener("click", function () {' +
      'this.disabled = true; google.script.run.withSuccessHandler(function (t) { document.getElementById("r").textContent = t; })' +
      '.desinscrire(' + jsSur(email) + ', ' + jsSur(k) + '); });</script>'
    : '<p>Ce lien n’est pas valide. Vous pouvez simplement répondre au mail reçu.</p>';
  return HtmlService.createHtmlOutput('<div style="font-family:sans-serif;max-width:520px;margin:40px auto;font-size:16px">' +
    html + '<p>' + NOM + ' — ' + TELEPHONE + '</p></div>').setTitle('Relances — ' + NOM);
}

function jsSur(v) { return JSON.stringify(String(v)).replace(/</g, '\\u003c').replace(/>/g, '\\u003e'); }

function desinscrire(email, k) {
  email = normEmail(email);
  if (!email || String(k) !== cleDesinscription(email)) return 'Lien non valide.';
  var feuille = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Leads');
  var vals = feuille.getRange(1, 1, feuille.getLastRow(), feuille.getLastColumn()).getValues();
  var col = colonnes(vals[0]);
  for (var i = 1; i < vals.length; i++) {
    if (normEmail(vals[i][col.email]) === email) feuille.getRange(i + 1, col.statut + 1).setValue(STATUT_DESINSCRIT);
  }
  MailApp.sendEmail({ to: moi(), subject: '🚫 Désinscription des relances : ' + email,
    body: email + ' ne souhaite plus recevoir de relance automatique. Son statut est passé à « ' + STATUT_DESINSCRIT + ' » dans « Leads site ».' });
  return 'C’est noté : vous ne recevrez plus de relance. Merci et bonne journée.';
}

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
