/*
 * Tests des relances automatiques (google/Code.gs), sans Google : les services Apps Script sont simulés.
 * Lancer : node --test google/tests/
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const CODE = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8');
const ENTETE = ['date', 'type', 'prenom', 'nom', 'tel', 'email', 'adresse', 'ville', 'code_postal', 'bien',
  'surface', 'pieces', 'terrain', 'etat', 'dpe', 'garage', 'exterieur', 'constructible', 'delai', 'proprietaire',
  'estimation_basse', 'estimation_haute', 'creneau', 'commune', 'bien_url', 'message', 'consentement', 'page',
  'statut', 'relance_1', 'relance_2'];

function formatDate(date, tz, motif) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short'
  }).formatToParts(date).map((x) => [x.type, x.value]));
  const u = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[p.weekday];
  return motif.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace(/\bH\b/, String(Number(p.hour))).replace(/^u$/, String(u));
}

/* Crée un environnement Apps Script simulé avec une feuille Leads. */
function environnement({ lignes = [], maintenant, ontEcrit = [] }) {
  const grille = [ENTETE.slice()].concat(lignes.map((l) => ENTETE.map((c) => (l[c] === undefined ? '' : l[c]))));
  const mails = [], journaux = [], proprietes = {};
  const feuille = {
    getLastRow: () => grille.length,
    getLastColumn: () => ENTETE.length,
    getRange: (ligne, colonne, nl = 1, nc = 1) => ({
      getValues: () => grille.slice(ligne - 1, ligne - 1 + nl).map((r) => r.slice(colonne - 1, colonne - 1 + nc)),
      setValue(v) { grille[ligne - 1][colonne - 1] = v; return this; },
      setNumberFormat() { return this; }
    })
  };
  const DateFigee = class extends Date {
    constructor(...a) { if (a.length) super(...a); else super(maintenant); }
    static now() { return new Date(maintenant).getTime(); }
  };
  const ctx = {
    Date: DateFigee, JSON, Math, Number, String, isNaN, Error, Object, Array,
    Utilities: {
      formatDate,
      getUuid: () => crypto.randomUUID(),
      computeHmacSha256Signature: (v, k) => Array.from(crypto.createHmac('sha256', k).update(v).digest()).map((b) => (b > 127 ? b - 256 : b))
    },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => (n === 'Leads' ? feuille : null) }) },
    MailApp: { sendEmail: (m) => { if (/invalide/.test(m.to)) throw new Error('Invalid email: ' + m.to); mails.push(m); } },
    GmailApp: { search: (q) => (ontEcrit.some((e) => q.startsWith('from:' + e + ' ')) ? [{}] : []) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'michael@exemple.fr' }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => proprietes[k] || null, setProperty: (k, v) => { proprietes[k] = v; } }) },
    HtmlService: { createHtmlOutput: (h) => ({ html: h, setTitle() { return this; } }) },
    Logger: { log: (t) => journaux.push(String(t)) }
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  return { ctx, grille, mails, journaux, statut: (i) => grille[i + 1][ENTETE.indexOf('statut')], col: (i, c) => grille[i + 1][ENTETE.indexOf(c)] };
}

// Lundi 21 décembre 2026, 9 h 15 à Paris (8 h 15 UTC).
const LUNDI_9H = '2026-12-21T08:15:00Z';
const lead = (o) => Object.assign({ type: 'estimation', prenom: 'Julie', nom: 'Martin', email: 'julie@exemple.fr', bien: 'maison', ville: 'Gorcy', statut: 'Nouveau' }, o);

test('relance 1 à J+3 (jours calendaires) et marque la feuille', () => {
  const env = environnement({ maintenant: LUNDI_9H, lignes: [lead({ date: '2026-12-18T21:30:00Z' })] }); // vendredi 22 h 30 Paris
  const r = env.ctx.relances();
  assert.equal(r.length, 1);
  assert.equal(env.mails[0].to, 'julie@exemple.fr');
  assert.match(env.mails[0].subject, /Votre estimation à Gorcy/);
  assert.equal(env.col(0, 'relance_1'), '21/12/2026');
  assert.match(env.mails[1].subject, /Relances envoyées aujourd’hui \(1\)/);
});

test('pas de relance avant J+3', () => {
  const env = environnement({ maintenant: LUNDI_9H, lignes: [lead({ date: '2026-12-19T10:00:00Z' })] });
  assert.equal(env.ctx.relances().length, 0);
  assert.equal(env.mails.length, 0);
});

test('relance 2 à J+10, une seule relance par jour', () => {
  const env = environnement({ maintenant: LUNDI_9H, lignes: [lead({ date: '2026-12-11T16:31:00Z', relance_1: '15/12/2026' })] });
  env.ctx.relances();
  assert.match(env.mails[0].subject, /Une visite gratuite/);
  assert.equal(env.col(0, 'relance_2'), '21/12/2026');
  // Relancer une deuxième fois le même jour ne renvoie rien.
  assert.deepEqual(env.ctx.planifierRelances(env.grille, new Date(LUNDI_9H), null).length, 0);
});

test('rien le week-end ni en dehors de 9 h - 10 h (Paris)', () => {
  const lignes = [lead({ date: '2026-12-15T10:00:00Z' })];
  assert.equal(environnement({ maintenant: '2026-12-19T08:15:00Z', lignes }).ctx.relances().length, 0); // samedi
  assert.equal(environnement({ maintenant: '2026-12-20T08:15:00Z', lignes }).ctx.relances().length, 0); // dimanche
  assert.equal(environnement({ maintenant: '2026-12-21T09:15:00Z', lignes }).ctx.relances().length, 0); // lundi 10 h 15
  assert.equal(environnement({ maintenant: '2026-12-21T07:15:00Z', lignes }).ctx.relances().length, 0); // lundi 8 h 15
  assert.equal(environnement({ maintenant: LUNDI_9H, lignes }).ctx.relances().length, 1);
  // Heure d'été : 9 h 15 à Paris = 7 h 15 UTC.
  assert.equal(environnement({ maintenant: '2026-06-18T07:15:00Z', lignes: [lead({ date: '2026-06-15T10:00:00Z' })] }).ctx.relances().length, 1);
});

test('lead déjà avancé : un statut sur n’importe quelle ligne de la personne arrête tout', () => {
  const env = environnement({ maintenant: LUNDI_9H, lignes: [
    lead({ date: '2026-12-10T10:00:00Z', statut: 'RDV fixé' }),
    lead({ date: '2026-12-18T10:00:00Z', email: ' Julie@Exemple.fr ', statut: 'Nouveau' })
  ] });
  assert.equal(env.ctx.relances().length, 0);
});

test('statut en minuscules ou avec espaces toujours reconnu', () => {
  const env = environnement({ maintenant: LUNDI_9H, lignes: [lead({ date: '2026-12-18T10:00:00Z', statut: ' injoignable ' })] });
  assert.equal(env.ctx.relances().length, 1);
});

test('types non concernés (visite, contact) : pas de relance', () => {
  const env = environnement({ maintenant: LUNDI_9H, lignes: [lead({ date: '2026-12-18T10:00:00Z', type: 'visite' }), lead({ date: '2026-12-18T10:00:00Z', type: 'contact', email: 'b@exemple.fr' })] });
  assert.equal(env.ctx.relances().length, 0);
});

test('une personne qui vous a écrit depuis sa demande n’est pas relancée', () => {
  const env = environnement({ maintenant: LUNDI_9H, ontEcrit: ['julie@exemple.fr'], lignes: [lead({ date: '2026-12-18T10:00:00Z' })] });
  assert.equal(env.ctx.relances().length, 0);
});

test('une adresse invalide ne bloque pas les autres relances', () => {
  const env = environnement({ maintenant: LUNDI_9H, lignes: [
    lead({ date: '2026-12-18T10:00:00Z', email: 'invalide@' }),
    lead({ date: '2026-12-18T10:00:00Z', email: 'paul@exemple.fr', prenom: 'Paul' })
  ] });
  const r = env.ctx.relances();
  assert.equal(r.length, 2);
  assert.equal(env.mails[0].to, 'paul@exemple.fr');
  assert.equal(env.col(0, 'relance_1'), '');            // échec : pas marqué, on réessaiera demain
  assert.match(env.mails[1].subject, /1 échec/);
});

test('plusieurs demandes : un seul mail, au pluriel, et toutes les lignes marquées ; une visite ne compte pas', () => {
  const env = environnement({ maintenant: LUNDI_9H, lignes: [
    lead({ date: '2026-12-17T10:00:00Z', ville: 'Longwy' }),
    lead({ date: '2026-12-18T10:00:00Z', type: 'visite' }),
    lead({ date: '2026-12-18T11:00:00Z' })
  ] });
  env.ctx.relances();
  assert.equal(env.mails.length, 2);
  assert.match(env.mails[0].subject, /Vos estimations/);
  assert.equal(env.col(0, 'relance_1'), '21/12/2026');
  assert.equal(env.col(1, 'relance_1'), '');
  assert.equal(env.col(2, 'relance_1'), '21/12/2026');
});

test('sans prénom : « Bonjour, » et pas « Bonjour , »', () => {
  const env = environnement({ maintenant: LUNDI_9H, lignes: [lead({ date: '2026-12-18T10:00:00Z', prenom: '' })] });
  env.ctx.relances();
  assert.match(env.mails[0].body, /^Bonjour,\n/);
});

test('aperçu : aucun envoi, aucune écriture, même le week-end', () => {
  const env = environnement({ maintenant: '2026-12-19T15:00:00Z', lignes: [lead({ date: '2026-12-15T10:00:00Z' })] });
  const r = env.ctx.apercuRelances();
  assert.equal(r.length, 1);
  assert.equal(env.mails.length, 0);
  assert.equal(env.col(0, 'relance_1'), '');
  assert.match(env.journaux[0], /julie@exemple.fr\) : relance 1/);
});

test('essai : envoyé à vous-même uniquement, rien n’est écrit', () => {
  const env = environnement({ maintenant: '2026-12-19T15:00:00Z', lignes: [lead({ date: '2026-12-15T10:00:00Z' })] });
  env.ctx.essaiRelances();
  assert.equal(env.mails.length, 1);
  assert.equal(env.mails[0].to, 'michael@exemple.fr');
  assert.match(env.mails[0].subject, /^\[ESSAI relance 1\]/);
  assert.equal(env.col(0, 'relance_1'), '');
});

test('désinscription : lien dans le mail, confirmation, statut « Désinscrit », plus aucune relance', () => {
  const env = environnement({ maintenant: LUNDI_9H, lignes: [lead({ date: '2026-12-18T10:00:00Z' })] });
  env.ctx.relances();
  const corps = env.mails[0].body;
  const lien = corps.match(/Pour ne plus recevoir de relance : (\S+)/)[1];
  assert.match(env.mails[0].htmlBody, /cliquez ici/);
  const params = new URL(lien).searchParams;
  // Ouvrir le lien n'efface rien (les antivirus de messagerie visitent les liens) : il faut confirmer.
  const page = env.ctx.doGet({ parameter: { stop: params.get('stop'), k: params.get('k') } });
  assert.match(page.html, /Confirmer/);
  assert.equal(env.statut(0), 'Nouveau');
  // Une clé fausse est refusée.
  assert.equal(env.ctx.desinscrire('julie@exemple.fr', 'faux'), 'Lien non valide.');
  assert.match(env.ctx.doGet({ parameter: { stop: 'julie@exemple.fr', k: 'faux' } }).html, /pas valide/);
  env.ctx.desinscrire(params.get('stop'), params.get('k'));
  assert.equal(env.statut(0), 'Désinscrit');
  assert.equal(env.ctx.planifierRelances(env.grille, new Date('2026-12-28T08:15:00Z'), null).length, 0);
});

test('colonne manquante : relances suspendues et alerte', () => {
  const env = environnement({ maintenant: LUNDI_9H, lignes: [lead({ date: '2026-12-18T10:00:00Z' })] });
  env.grille[0][ENTETE.indexOf('relance_1')] = '';
  assert.throws(() => env.ctx.relances(), /relance_1/);
  assert.equal(env.mails.length, 1);
  assert.match(env.mails[0].subject, /suspendues/);
});

test('jours fériés : Pâques, Ascension, Pentecôte et fêtes fixes ; Vendredi saint et 26/12 travaillés (Meurthe-et-Moselle)', () => {
  const env = environnement({ maintenant: LUNDI_9H });
  const f27 = env.ctx.joursFeries(2027);
  for (const j of ['2027-01-01', '2027-03-29', '2027-05-01', '2027-05-06', '2027-05-08', '2027-05-17',
    '2027-07-14', '2027-08-15', '2027-11-01', '2027-11-11', '2027-12-25']) assert.ok(f27.includes(j), j);
  assert.ok(!f27.includes('2027-03-26'), 'Vendredi saint travaillé');
  assert.ok(!f27.includes('2027-12-26'), '26 décembre travaillé');
  assert.ok(env.ctx.joursFeries(2026).includes('2026-04-06'));   // lundi de Pâques 2026
  assert.equal(env.ctx.estFerie('2026-12-21'), false);
});

test('rien un jour férié en semaine, même à 9 h', () => {
  // Vendredi 25 décembre 2026, lundi de Pentecôte 17 mai 2027, lundi de Pâques 29 mars 2027, Ascension 6 mai 2027.
  for (const [maintenant, date] of [['2026-12-25T08:15:00Z', '2026-12-22T10:00:00Z'], ['2027-05-17T07:15:00Z', '2027-05-14T10:00:00Z'],
    ['2027-03-29T07:15:00Z', '2027-03-26T10:00:00Z'], ['2027-05-06T07:15:00Z', '2027-05-03T10:00:00Z']]) {
    const env = environnement({ maintenant, lignes: [lead({ date })] });
    assert.deepEqual(Array.from(env.ctx.relances()), [], maintenant);
    assert.equal(env.mails.length, 0, maintenant);
  }
});

test('Vendredi saint et 26 décembre : les relances partent normalement', () => {
  const env = environnement({ maintenant: '2027-03-26T08:15:00Z', lignes: [lead({ date: '2027-03-23T10:00:00Z' })] });
  env.ctx.relances();
  assert.equal(env.mails.filter((m) => m.to === 'julie@exemple.fr').length, 1);
  assert.equal(environnement({ maintenant: LUNDI_9H }).ctx.estFerie('2028-12-26'), false);
});

test('relance due un jour férié : elle part le jour ouvré suivant', () => {
  // Demande le mardi 22/12 : J+3 = vendredi 25/12 (Noël), puis week-end → relance 1 le lundi 28/12.
  const env = environnement({ maintenant: '2026-12-28T08:15:00Z', lignes: [lead({ date: '2026-12-22T10:00:00Z' })] });
  env.ctx.relances();
  assert.equal(env.mails.filter((m) => m.to === 'julie@exemple.fr').length, 1);
  assert.equal(env.col(0, 'relance_1'), '28/12/2026');
  // Relance 2 due le vendredi 1/1 (férié) pour une demande du 22/12 : part le lundi 4/1 (J+13).
  const env2 = environnement({ maintenant: '2027-01-04T08:15:00Z', lignes: [lead({ date: '2026-12-22T10:00:00Z', relance_1: '28/12/2026' })] });
  env2.ctx.relances();
  assert.equal(env2.mails.filter((m) => m.to === 'julie@exemple.fr').length, 1);
  assert.equal(env2.col(0, 'relance_2'), '04/01/2027');
});
