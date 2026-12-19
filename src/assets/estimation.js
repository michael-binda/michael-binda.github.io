/* Parcours d'estimation en ligne.
   La fourchette part du prix médian au m² réellement constaté dans la commune
   (données publiques DVF), ajusté par les coefficients ci-dessous.
   Ces coefficients sont des hypothèses de départ : ajustez-les à votre expérience du terrain. */
(function () {
  'use strict';
  var COEF = {
    etat: { renover: -0.15, rafraichir: -0.06, bon: 0, neuf: 0.08 },
    dpe: { ab: 0.04, cd: 0, e: -0.03, fg: -0.08, inconnu: 0 },
    garage: 0.03,
    exterieur: { maison: 0.03, appartement: 0.04 },
    // effet de taille : les petites surfaces se vendent plus cher au m², les grandes moins
    surface: {
      maison: [[70, 0.05], [150, 0], [Infinity, -0.06]],
      appartement: [[40, 0.08], [100, 0], [Infinity, -0.05]]
    },
    // demi-largeur de la fourchette selon la solidité des données locales
    marge: { solide: 0.10, moyenne: 0.14, secteur: 0.17 }
  };

  var root = document.getElementById('estimation');
  if (!root) return;
  var PRIX = window.PRIX, SITE = window.SITE || {};
  var steps = Array.prototype.slice.call(root.querySelectorAll('.est-step'));
  var bar = root.querySelector('.progress i'), label = root.querySelector('.progress-n');
  var state = { adresse: '', citycode: '', ville: '', cp: '' };
  var current = 0;
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var NB_QUESTIONS = steps.length - 1; // la dernière étape est le résultat

  function go(n, back) {
    steps[current].classList.remove('active', 'back');
    current = n;
    steps[n].classList.toggle('back', !!back);
    steps[n].classList.add('active');
    var pct = Math.min(100, Math.round((n / NB_QUESTIONS) * 100));
    bar.style.width = Math.max(6, pct) + '%';
    label.textContent = n < NB_QUESTIONS ? 'Étape ' + (n + 1) + ' sur ' + NB_QUESTIONS : 'Votre estimation';
    if (n > 0) {
      // Le focus suit l'étape affichée (sinon il reste sur un élément masqué, perdu pour le clavier et les lecteurs d'écran)
      setTimeout(function () {
        var cands = steps[n].querySelectorAll('input:not([type=radio]):not([type=checkbox]), [tabindex="-1"]');
        for (var i = 0; i < cands.length; i++) {
          if (!cands[i].closest('[hidden]')) { cands[i].focus({ preventScroll: true }); break; }
        }
      }, 350);
    }
    var top = root.getBoundingClientRect().top + window.scrollY - 100;
    if (window.scrollY > top) window.scrollTo({ top: top, behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  function val(name) {
    var el = root.querySelector('[name="' + name + '"]:checked') || root.querySelector('[name="' + name + '"]:not([type=radio]):not([type=checkbox])');
    return el ? el.value : '';
  }
  // Accepte « 95,5 », « 95.5 » ou « 95 m² »
  function num(name) { return parseFloat(String(val(name)).replace(',', '.').replace(/[^\d.]/g, '')); }
  // Un champ masqué (question qui ne concerne pas ce type de bien) ne doit pas être envoyé
  function applicable(name) {
    var el = root.querySelector('[name="' + name + '"]');
    return !(el && el.closest('[hidden]'));
  }
  function checked(name) { var el = root.querySelector('[name="' + name + '"]'); return !!(el && el.checked); }

  /* --- Adresse : autocomplétion (service public de géocodage) --- */
  var input = root.querySelector('#est-adresse'), list = root.querySelector('.ac-list'), timer, results = [], hl = -1, seq = 0;
  function openList(open) {
    list.classList.toggle('open', open);
    input.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) { hl = -1; input.removeAttribute('aria-activedescendant'); }
  }
  function highlight(i) {
    var opts = list.querySelectorAll('[role=option]');
    hl = (i + opts.length) % opts.length;
    opts.forEach(function (o, k) { o.classList.toggle('hl', k === hl); o.setAttribute('aria-selected', k === hl ? 'true' : 'false'); });
    input.setAttribute('aria-activedescendant', opts[hl].id);
  }
  function pick(f) {
    var p = f.properties;
    state.adresse = p.label; state.citycode = p.citycode; state.ville = p.city; state.cp = p.postcode;
    input.value = p.label;
    openList(false);
  }
  function search() {
    var q = input.value.trim(), n = ++seq;
    if (q.length < 4) { openList(false); return; }
    fetch('https://data.geopf.fr/geocodage/search?limit=5&autocomplete=1&lat=49.52&lon=5.76&q=' + encodeURIComponent(q))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (n !== seq) return; // une réponse plus récente est déjà arrivée ou attendue
        results = j.features || [];
        list.innerHTML = '';
        results.forEach(function (f, i) {
          var b = document.createElement('div');
          b.id = 'est-adresse-opt-' + i;
          b.setAttribute('role', 'option');
          b.setAttribute('aria-selected', 'false');
          b.textContent = f.properties.name;
          var s = document.createElement('small');
          s.textContent = f.properties.postcode + ' ' + f.properties.city;
          b.appendChild(s);
          b.addEventListener('mousedown', function (e) { e.preventDefault(); }); // garde le focus dans le champ
          b.addEventListener('click', function () { pick(f); });
          list.appendChild(b);
        });
        openList(results.length > 0);
      })
      .catch(function () { if (n === seq) openList(false); });
  }
  input.addEventListener('input', function () {
    // Le texte a changé : l'adresse choisie et les propositions précédentes ne valent plus
    state.adresse = ''; state.citycode = ''; state.ville = ''; state.cp = ''; results = [];
    clearTimeout(timer); timer = setTimeout(search, 220);
  });
  input.addEventListener('keydown', function (e) {
    var open = list.classList.contains('open');
    if (e.key === 'ArrowDown' && open) { e.preventDefault(); highlight(hl + 1); }
    else if (e.key === 'ArrowUp' && open) { e.preventDefault(); highlight(hl - 1); }
    else if (e.key === 'Escape' && open) { e.preventDefault(); openList(false); }
    else if (e.key === 'Enter' && open && hl >= 0) { e.preventDefault(); e.stopPropagation(); pick(results[hl]); }
  });
  document.addEventListener('click', function (e) { if (!e.target.closest('.ac')) openList(false); });

  // Adresse ou commune transmise depuis une autre page
  var params = new URLSearchParams(location.search);
  if (params.get('adresse')) { input.value = params.get('adresse'); search(); }

  /* --- Validation étape par étape --- */
  function valid(n) {
    var step = steps[n], err = step.querySelector('.form-err'), msg = '', bad = null;
    step.querySelectorAll('[aria-invalid]').forEach(function (el) { el.removeAttribute('aria-invalid'); });
    function field(name) { return root.querySelector('[name="' + name + '"]'); }
    var id = step.dataset.step;
    if (id === 'adresse') {
      if (input.value.trim().length < 5) { msg = 'Indiquez l’adresse du bien (ou au moins la commune).'; bad = input; }
      else if (!state.citycode) {
        if (results.length) pick(results[0]);
        else { state.adresse = input.value.trim(); }
      }
    }
    if (id === 'type' && !val('type')) { msg = 'Choisissez un type de bien.'; bad = field('type'); }
    if (id === 'surface') {
      var s = num('surface');
      if (val('type') !== 'terrain') {
        if (!val('surface').trim()) { msg = 'Indiquez la surface habitable en m².'; bad = field('surface'); }
        else if (!(s >= 9 && s <= 1500)) { msg = 'La surface habitable doit être comprise entre 9 et 1 500 m².'; bad = field('surface'); }
        else if (val('terrain').trim() && !(num('terrain') > 0) && applicable('terrain')) { msg = 'Indiquez la surface du terrain en chiffres, ou laissez la case vide.'; bad = field('terrain'); }
      } else if (!(num('terrain') > 0)) { msg = 'Indiquez la surface du terrain en m².'; bad = field('terrain'); }
    }
    if (id === 'etat' && !val('etat') && val('type') !== 'terrain') { msg = 'Choisissez l’état général du bien.'; bad = field('etat'); }
    if (id === 'projet' && !val('delai')) { msg = 'Choisissez l’échéance de votre projet.'; bad = field('delai'); }
    if (id === 'contact') {
      var tel = val('tel').replace(/[\s.\-()\/]/g, '').replace(/^\+33\(?0/, '+33');
      if (!val('prenom').trim()) { msg = 'Indiquez votre prénom.'; bad = field('prenom'); }
      else if (!val('nom').trim()) { msg = 'Indiquez votre nom.'; bad = field('nom'); }
      else if (!/^(\+33|0033|0)[1-9]\d{8}$/.test(tel) && !/^(\+|00)[1-9]\d{7,13}$/.test(tel)) {
        msg = 'Indiquez un numéro de téléphone valide, par exemple 06 12 34 56 78 (ou +352… / +32… depuis l’étranger).'; bad = field('tel');
      }
      else if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(val('email').trim())) { msg = 'Indiquez une adresse e-mail valide, par exemple nom@exemple.fr.'; bad = field('email'); }
      else if (!checked('consent')) { msg = 'Merci de cocher la case de consentement pour recevoir votre estimation.'; bad = field('consent'); }
    }
    if (err) { err.textContent = msg; step.classList.toggle('has-err', !!msg); }
    if (bad) {
      if (bad.type !== 'radio') bad.setAttribute('aria-invalid', 'true');
      bad.focus();
    }
    return !msg;
  }

  /* --- Calcul --- */
  function estimate() {
    var type = val('type');
    if (type !== 'maison' && type !== 'appartement') return null;
    var commune = PRIX.communes[state.citycode], ref, niveau, base;
    if (commune && commune[type]) {
      ref = commune[type]; base = commune.nom;
      niveau = ref.ventes >= 30 ? 'solide' : 'moyenne';
    } else {
      ref = PRIX.secteur[type]; base = null; niveau = 'secteur';
    }
    var surface = num('surface');
    var k = 1 + (COEF.etat[val('etat')] || 0) + (COEF.dpe[val('dpe')] || 0);
    if (checked('garage')) k += COEF.garage;
    if (checked('exterieur')) k += COEF.exterieur[type];
    var tailles = COEF.surface[type];
    for (var i = 0; i < tailles.length; i++) { if (surface < tailles[i][0]) { k += tailles[i][1]; break; } }
    var centre = ref.median * k * surface, m = COEF.marge[niveau];
    var arrondi = function (x) { return Math.round(x / 1000) * 1000; };
    return { bas: arrondi(centre * (1 - m)), haut: arrondi(centre * (1 + m)), m2: Math.round(ref.median * k), ventes: ref.ventes, base: base, niveau: niveau };
  }

  function payload(est) {
    var d = {
      type: 'estimation', prenom: val('prenom').trim(), nom: val('nom').trim(), tel: val('tel').trim(), email: val('email').trim(),
      adresse: state.adresse || input.value.trim(), ville: state.ville, code_postal: state.cp,
      bien: val('type'), surface: '', pieces: '', terrain: '', etat: '', dpe: '', garage: '', exterieur: '', constructible: '',
      delai: val('delai'), proprietaire: val('proprietaire'), consentement: 'oui'
    };
    // On n'envoie que les réponses aux questions affichées pour ce type de bien
    ['pieces', 'etat', 'dpe', 'constructible'].forEach(function (k) { if (applicable(k)) d[k] = val(k); });
    ['surface', 'terrain'].forEach(function (k) { if (applicable(k) && val(k).trim()) d[k] = String(num(k)); });
    ['garage', 'exterieur'].forEach(function (k) { if (applicable(k)) d[k] = checked(k) ? 'oui' : 'non'; });
    if (est) { d.estimation_basse = est.bas; d.estimation_haute = est.haut; }
    return d;
  }

  function euro(n) { return Math.round(n).toLocaleString('fr-FR') + ' €'; }

  // Envoi vers « Leads site » : un nouvel essai si le réseau a coupé, puis un message visible si cela échoue encore
  function send(d) {
    return window.sendLead(d).catch(function () {
      return new Promise(function (ok) { setTimeout(ok, 2000); }).then(function () { return window.sendLead(d); });
    });
  }
  function warn(where, text) {
    var p = document.createElement('p');
    p.className = 'result-warn';
    p.setAttribute('role', 'alert');
    p.textContent = text;
    where.appendChild(p);
  }

  function showResult() {
    var est = estimate(), box = root.querySelector('.result-body');
    send(payload(est)).catch(function () {
      warn(box, 'Votre demande n’a pas pu m’être transmise (problème de connexion). Pour être sûr que je vous recontacte, appelez-moi au ' +
        (SITE.tel || 'numéro ci-dessous') + '.');
    });
    var prenom = val('prenom').trim();
    root.querySelector('.result-hello').textContent = 'Merci ' + prenom + ', voici votre première estimation';
    if (est) {
      var source = est.base
        ? 'Calcul fondé sur <strong>' + est.ventes + ' ventes réelles</strong> de ' + (val('type') === 'maison' ? 'maisons' : 'appartements') +
          ' à ' + est.base + ' (' + PRIX.annees[0] + '–' + PRIX.annees[PRIX.annees.length - 1] + '), ajusté selon vos réponses.'
        : 'Votre commune n’est pas couverte par les données publiques de ventes : cette fourchette s’appuie sur la référence du secteur de Longwy et reste plus large.';
      box.innerHTML =
        '<p class="result-range"><span data-v="' + est.bas + '">0 €</span> – <span data-v="' + est.haut + '">0 €</span>' +
        '<small>soit environ ' + est.m2.toLocaleString('fr-FR') + ' €/m²</small></p>' +
        '<div class="gauge"></div><div class="gauge-legend"><span>Fourchette basse</span><span>Fourchette haute</span></div>' +
        '<p class="result-note">' + source + ' Il s’agit d’une <strong>première indication</strong> : elle ne tient pas compte de la rue, ' +
        'de la luminosité, des travaux réalisés ni de la demande actuelle. Seule une visite permet de fixer le bon prix de mise en vente.</p>';
      box.querySelectorAll('[data-v]').forEach(function (el) {
        var target = +el.dataset.v, t0 = performance.now();
        (function tick(now) {
          var t = Math.min(1, (now - t0) / 1500), e = 1 - Math.pow(1 - t, 3);
          el.textContent = euro(Math.round(target * e / 1000) * 1000);
          if (t < 1) requestAnimationFrame(tick);
        })(t0);
      });
    } else {
      box.innerHTML = '<p class="result-note">Pour un terrain ou un bien atypique, un calcul automatique ne serait pas sérieux : le prix dépend ' +
        'de la constructibilité, de la viabilisation et de l’emplacement exact. <strong>Je vous rappelle sous 24 h ouvrées</strong> pour ' +
        'en parler et vous donner un avis de valeur personnalisé, gratuitement.</p>';
    }
    go(NB_QUESTIONS);
  }

  /* --- Navigation --- */
  root.addEventListener('click', function (e) {
    var next = e.target.closest('[data-next]'), back = e.target.closest('[data-back]');
    if (next) {
      e.preventDefault();
      if (!valid(current)) return;
      if (current === NB_QUESTIONS - 1) { next.disabled = true; showResult(); }
      else go(current + 1);
    }
    if (back) { e.preventDefault(); go(current - 1, true); }
  });
  root.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') {
      e.preventDefault();
      var btn = steps[current].querySelector('[data-next]');
      if (btn) btn.click();
    }
  });
  // Terrain : on masque les questions qui ne s'appliquent pas
  root.querySelectorAll('[name=type]').forEach(function (r) {
    r.addEventListener('change', function () {
      var t = val('type');
      root.querySelectorAll('[data-only]').forEach(function (el) {
        el.hidden = el.dataset.only.split(' ').indexOf(t) === -1;
      });
    });
  });
  // Passage automatique à l'étape suivante seulement au clic ou au toucher : au clavier, les flèches
  // changent la sélection et feraient sauter l'étape avant d'avoir pu choisir.
  var pointerAt = 0, typeStep = root.querySelector('[data-step=type] .choices');
  typeStep.addEventListener('pointerdown', function () { pointerAt = Date.now(); });
  typeStep.addEventListener('click', function (e) {
    if (!e.target.matches('[name=type]') || Date.now() - pointerAt > 1500) return;
    setTimeout(function () { if (steps[current].dataset.step === 'type' && valid(current)) go(current + 1); }, 260);
  });
  // Demande de rendez-vous après le résultat
  var rdv = root.querySelector('#est-rdv');
  if (rdv) {
    rdv.addEventListener('click', function () {
      var d = payload(estimate());
      d.type = 'rendez-vous';
      d.creneau = val('creneau');
      rdv.disabled = true;
      var old = root.querySelector('.result-actions .result-warn');
      if (old) old.remove();
      send(d).then(function () {
        var actions = root.querySelector('.result-actions');
        actions.innerHTML =
          '<p class="result-note" role="status" tabindex="-1" style="text-align:center"><strong>C’est noté.</strong> Je vous appelle ' +
          (d.creneau ? d.creneau.toLowerCase() : 'sous 24 h ouvrées') + ' pour convenir d’une visite.</p>';
        actions.firstChild.focus();
      }, function () {
        rdv.disabled = false;
        warn(root.querySelector('.result-actions'), 'La demande n’est pas partie (problème de connexion). Réessayez ou appelez-moi directement.');
      });
    });
  }
  go(0);
})();
