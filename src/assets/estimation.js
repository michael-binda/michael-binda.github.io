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
  var progress = root.querySelector('.progress'), bar = progress.querySelector('i'), label = root.querySelector('.progress-n');
  var state = { adresse: '', citycode: '', ville: '', cp: '' };
  var current = 0;
  var NB_QUESTIONS = steps.length - 1; // la dernière étape est le résultat
  var TEL = (document.querySelector('a[href^="tel:"]') || {}).textContent || '';

  function go(n, back) {
    steps[current].classList.remove('active', 'back');
    current = n;
    steps[n].classList.toggle('back', !!back);
    steps[n].classList.add('active');
    var pct = Math.min(100, Math.round((n / NB_QUESTIONS) * 100));
    bar.style.width = Math.max(6, pct) + '%';
    var txt = n < NB_QUESTIONS ? 'Étape ' + (n + 1) + ' sur ' + NB_QUESTIONS : 'Votre estimation';
    label.textContent = txt;
    progress.setAttribute('aria-valuenow', Math.min(n + 1, NB_QUESTIONS));
    progress.setAttribute('aria-valuetext', txt);
    var top = root.getBoundingClientRect().top + window.scrollY - 100;
    if (window.scrollY > top) window.scrollTo({ top: top, behavior: 'smooth' });
    // Le focus va sur la question : le lecteur d'écran l'annonce, et le clavier mobile ne s'ouvre pas tout seul.
    if (n > 0) {
      var h = steps[n].querySelector('h2');
      if (h) setTimeout(function () { h.focus({ preventScroll: true }); }, 60);
    }
  }

  function field(name) { return root.querySelector('[name="' + name + '"]:not([type=radio])'); }
  function val(name) {
    var el = root.querySelector('[name="' + name + '"]:checked') || root.querySelector('[name="' + name + '"]:not([type=radio]):not([type=checkbox])');
    return el ? el.value : '';
  }
  function checked(name) { var el = root.querySelector('[name="' + name + '"]'); return !!(el && el.checked); }
  // « 95,5 m² » → 95.5 ; renvoie NaN si ce n'est pas un nombre
  function num(v) {
    v = String(v || '').replace(/\s|m²|m2/gi, '').replace(',', '.');
    return /^\d+(\.\d+)?$/.test(v) ? parseFloat(v) : NaN;
  }

  /* --- Messages d'erreur au plus près des champs --- */
  function setErr(el, msg) {
    var box = el.closest('.field') || el.parentNode;
    var id = (el.id || el.name) + '-err', p = box.querySelector('.field-err');
    if (!p) {
      p = document.createElement('p');
      p.className = 'field-err';
      p.id = id;
      box.appendChild(p);
    }
    p.textContent = msg || '';
    box.classList.toggle('invalid', !!msg);
    var desc = (el.getAttribute('aria-describedby') || '').split(' ').filter(function (x) { return x && x !== id; });
    if (msg) { el.setAttribute('aria-invalid', 'true'); desc.push(id); }
    else el.removeAttribute('aria-invalid');
    if (desc.length) el.setAttribute('aria-describedby', desc.join(' ')); else el.removeAttribute('aria-describedby');
  }

  /* --- Adresse : autocomplétion accessible (service public de géocodage) --- */
  var input = root.querySelector('#est-adresse'), list = root.querySelector('.ac-list'),
    acStatus = root.querySelector('#est-adresse-statut'), timer, results = [], hl = -1, seq = 0;
  function openList(open) {
    list.classList.toggle('open', open);
    input.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) { hl = -1; input.removeAttribute('aria-activedescendant'); }
  }
  function highlight(i) {
    var opts = list.querySelectorAll('[role=option]');
    if (!opts.length) return;
    hl = (i + opts.length) % opts.length;
    opts.forEach(function (o, k) { o.classList.toggle('hl', k === hl); o.setAttribute('aria-selected', k === hl ? 'true' : 'false'); });
    input.setAttribute('aria-activedescendant', opts[hl].id);
    opts[hl].scrollIntoView({ block: 'nearest' });
  }
  function pick(f) {
    var p = f.properties;
    state.adresse = p.label; state.citycode = p.citycode; state.ville = p.city; state.cp = p.postcode;
    input.value = p.label;
    openList(false);
    setErr(input, '');
  }
  function search() {
    var q = input.value.trim(), mine = ++seq;
    state.citycode = ''; state.ville = ''; state.cp = ''; state.adresse = '';
    if (q.length < 4) { results = []; openList(false); return; }
    fetch('https://data.geopf.fr/geocodage/search?limit=5&autocomplete=1&lat=49.52&lon=5.76&q=' + encodeURIComponent(q))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (mine !== seq) return; // une frappe plus récente a pris le relais
        results = j.features || [];
        list.innerHTML = '';
        results.forEach(function (f, k) {
          var o = document.createElement('div');
          o.setAttribute('role', 'option');
          o.id = 'est-adresse-opt-' + k;
          o.setAttribute('aria-selected', 'false');
          o.textContent = f.properties.name;
          var s = document.createElement('small');
          s.textContent = f.properties.postcode + ' ' + f.properties.city;
          o.appendChild(s);
          // mousedown plutôt que click : le choix est pris avant que le champ ne perde le focus
          o.addEventListener('mousedown', function (e) { e.preventDefault(); pick(f); });
          list.appendChild(o);
        });
        openList(results.length > 0);
        acStatus.textContent = results.length
          ? results.length + ' adresse' + (results.length > 1 ? 's proposées' : ' proposée') + '. Flèches haut et bas pour choisir, Entrée pour valider.'
          : 'Aucune adresse trouvée. Vous pouvez continuer avec votre saisie.';
      })
      .catch(function () { if (mine === seq) { results = []; openList(false); } });
  }
  input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(search, 220); });
  input.addEventListener('keydown', function (e) {
    var open = list.classList.contains('open');
    if (e.key === 'ArrowDown' && results.length) { e.preventDefault(); if (!open) openList(true); highlight(hl + 1); }
    else if (e.key === 'ArrowUp' && open) { e.preventDefault(); highlight(hl - 1); }
    else if (e.key === 'Escape' && open) { e.preventDefault(); openList(false); }
    else if (e.key === 'Enter' && open && hl >= 0) { e.preventDefault(); e.stopPropagation(); pick(results[hl]); }
  });
  input.addEventListener('blur', function () { setTimeout(function () { openList(false); }, 120); });
  document.addEventListener('click', function (e) { if (!e.target.closest('.ac')) openList(false); });

  // Adresse ou commune transmise depuis une autre page
  var params = new URLSearchParams(location.search);
  if (params.get('adresse')) { input.value = params.get('adresse'); search(); }

  /* --- Validation étape par étape : renvoie le premier élément en erreur, ou null --- */
  function check(n) {
    var step = steps[n], id = step.dataset.step, type = val('type'), errs = [], groupMsg = '';
    function test(el, msg) { setErr(el, msg); if (msg) errs.push(el); }

    if (id === 'adresse') {
      var a = input.value.trim();
      test(input, a.length < 3 ? 'Indiquez l’adresse du bien, ou au moins sa commune (ex. Longwy).' : '');
      if (!errs.length && !state.citycode) {
        if (results.length) pick(results[0]);
        else { state.adresse = a; }
      }
    }
    if (id === 'type' && !type) groupMsg = 'Choisissez un type de bien pour continuer.';
    if (id === 'surface') {
      var s = field('surface'), t = field('terrain');
      if (type !== 'terrain') {
        var sv = num(s.value);
        test(s, !s.value.trim() ? 'Indiquez la surface habitable, en m².'
          : isNaN(sv) ? 'Indiquez un nombre, par exemple 95.'
          : sv < 9 ? 'La surface habitable ne peut pas être inférieure à 9 m².'
          : sv > 1500 ? 'Pour un bien de plus de 1 500 m², appelez-moi directement' + (TEL ? ' au ' + TEL : '') + '.' : '');
        if (!isNaN(sv)) s.value = String(sv);
      } else setErr(s, '');
      var tv = num(t.value);
      if (!isNaN(tv)) t.value = String(tv);
      if (type === 'terrain') test(t, !t.value.trim() ? 'Indiquez la surface du terrain, en m².' : !(tv > 0) ? 'Indiquez un nombre, par exemple 450.' : '');
      else if (type === 'maison' && t.value.trim()) test(t, isNaN(tv) ? 'Indiquez un nombre, par exemple 450, ou laissez vide.' : '');
      else setErr(t, '');
    }
    if (id === 'etat' && type !== 'terrain' && !val('etat')) groupMsg = 'Choisissez l’état général du bien.';
    if (id === 'projet' && !val('delai')) groupMsg = 'Choisissez l’échéance de votre projet.';
    if (id === 'contact') {
      var tel = val('tel').replace(/[\s.\-()\/]/g, ''), mail = val('email').trim();
      test(field('prenom'), val('prenom').trim() ? '' : 'Indiquez votre prénom.');
      test(field('nom'), val('nom').trim() ? '' : 'Indiquez votre nom.');
      test(field('tel'), !tel ? 'Indiquez votre numéro de téléphone.'
        : (/^(\+33|0033|0)[1-9]\d{8}$/.test(tel) || /^(\+|00)[1-9]\d{7,13}$/.test(tel)) ? ''
        : 'Ce numéro semble incomplet : 10 chiffres, par exemple 06 12 34 56 78 (ou +352… / +32… depuis l’étranger).');
      test(field('email'), !mail ? 'Indiquez votre adresse e-mail : c’est là que je vous envoie l’estimation.'
        : /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(mail) ? '' : 'Cette adresse e-mail semble incomplète, par exemple prenom@gmail.com.');
      test(field('consent'), checked('consent') ? '' : 'Cochez cette case pour recevoir votre estimation.');
    }

    var err = step.querySelector('.form-err');
    var summary = groupMsg || (errs.length > 1 ? 'Il reste ' + errs.length + ' champs à corriger.' : '');
    if (err) { err.textContent = summary; step.classList.toggle('has-err', !!summary); }
    if (groupMsg) return step.querySelector('[role=radiogroup] input') || step;
    return errs[0] || null;
  }
  function valid(n) {
    var bad = check(n);
    steps[n].dataset.tried = '1';
    if (bad) {
      var target = bad.type === 'radio' ? (steps[n].querySelector('[role=radiogroup] input:checked') || bad) : bad;
      target.focus();
    }
    return !bad;
  }
  // Une fois la première tentative faite, les erreurs se mettent à jour pendant la saisie
  function recheck(e) {
    var step = e.target.closest('.est-step');
    if (step && step.dataset.tried && step === steps[current]) check(current);
  }
  root.addEventListener('change', recheck);
  root.addEventListener('focusout', function (e) { if (e.target.matches('input:not([type=radio]):not([type=checkbox])')) recheck(e); });
  root.addEventListener('input', function (e) {
    var box = e.target.closest('.field');
    if (box && box.classList.contains('invalid')) recheck(e);
  });
  // Surfaces : on remet la saisie au format numérique (« 95,5 m² » → « 95.5 »)
  ['surface', 'terrain'].forEach(function (n) {
    var el = field(n);
    el.addEventListener('blur', function () { var v = num(el.value); if (!isNaN(v)) el.value = String(v); });
  });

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
    var surface = parseFloat(val('surface'));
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
      bien: val('type'), surface: val('surface'), pieces: val('pieces'), terrain: val('terrain'),
      etat: val('etat'), dpe: val('dpe'), garage: checked('garage') ? 'oui' : 'non', exterieur: checked('exterieur') ? 'oui' : 'non',
      constructible: val('constructible'), delai: val('delai'), proprietaire: val('proprietaire'), consentement: 'oui'
    };
    if (est) { d.estimation_basse = est.bas; d.estimation_haute = est.haut; }
    return d;
  }

  function euro(n) { return Math.round(n).toLocaleString('fr-FR') + ' €'; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }

  /* --- Envoi de la demande, avec un message clair si le réseau fait défaut --- */
  var status = root.querySelector('.send-status');
  function sendEstimation(d) {
    status.className = 'send-status';
    status.textContent = '';
    window.sendLead(d).then(function () {
      status.className = 'send-status ok';
      status.innerHTML = '<span class="tick" aria-hidden="true">✓</span><span>Demande bien reçue. Vous allez recevoir ce résultat par e-mail à <strong>' +
        esc(d.email) + '</strong> (pensez à regarder dans les courriers indésirables).</span>';
    }).catch(function () {
      status.className = 'send-status ko';
      status.innerHTML = '<span>Votre estimation s’affiche, mais votre demande ne m’est pas parvenue (connexion interrompue). ' +
        '<button type="button" class="link-btn">Réessayer l’envoi</button>' + (TEL ? ' ou appelez-moi au ' + esc(TEL) : '') + '.</span>';
      status.querySelector('button').addEventListener('click', function () {
        status.textContent = 'Envoi en cours…';
        sendEstimation(d);
      });
    });
  }

  function showResult() {
    var est = estimate(), box = root.querySelector('.result-body');
    sendEstimation(payload(est));
    var prenom = val('prenom').trim();
    root.querySelector('.result-hello').textContent = 'Merci ' + prenom + ', voici votre première estimation';
    if (est) {
      var source = est.base
        ? 'Calcul fondé sur <strong>' + est.ventes + ' ventes réelles</strong> de ' + (val('type') === 'maison' ? 'maisons' : 'appartements') +
          ' à ' + esc(est.base) + ' (' + PRIX.annees[0] + '–' + PRIX.annees[PRIX.annees.length - 1] + '), ajusté selon vos réponses.'
        : 'Votre commune n’est pas couverte par les données publiques de ventes : cette fourchette s’appuie sur la référence du secteur de Longwy et reste plus large.';
      box.innerHTML =
        '<p class="sr-only">Entre ' + euro(est.bas) + ' et ' + euro(est.haut) + '.</p>' +
        '<p class="result-range" aria-hidden="true"><span data-v="' + est.bas + '">0 €</span> – <span data-v="' + est.haut + '">0 €</span>' +
        '<small>soit environ ' + est.m2.toLocaleString('fr-FR') + ' €/m²</small></p>' +
        '<div class="gauge" aria-hidden="true"></div><div class="gauge-legend" aria-hidden="true"><span>Fourchette basse</span><span>Fourchette haute</span></div>' +
        '<p class="result-note">' + source + ' Il s’agit d’une <strong>première indication</strong> : elle ne tient pas compte de la rue, ' +
        'de la luminosité, des travaux réalisés ni de la demande actuelle. Seule une visite permet de fixer le bon prix de mise en vente.</p>';
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      box.querySelectorAll('[data-v]').forEach(function (el) {
        var target = +el.dataset.v, t0 = performance.now();
        if (reduce) { el.textContent = euro(target); return; }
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
      if (next.disabled || !valid(current)) return;
      if (current === NB_QUESTIONS - 1) {
        next.disabled = true;
        next.setAttribute('aria-busy', 'true');
        showResult();
      } else go(current + 1);
    }
    if (back) { e.preventDefault(); go(current - 1, true); }
  });
  root.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && !e.defaultPrevented) {
      e.preventDefault();
      var btn = steps[current].querySelector('[data-next]');
      if (btn) btn.click();
    }
  });
  // Type de bien : on masque les questions qui ne s'appliquent pas.
  // Passage automatique à l'étape suivante seulement au clic/toucher : au clavier, les flèches
  // parcourent les choix sans quitter la question.
  var pointer = false;
  root.addEventListener('pointerdown', function () { pointer = true; });
  root.addEventListener('keydown', function () { pointer = false; });
  root.querySelectorAll('[name=type]').forEach(function (r) {
    r.addEventListener('change', function () {
      var t = val('type');
      root.querySelectorAll('[data-only]').forEach(function (el) {
        el.hidden = el.dataset.only.split(' ').indexOf(t) === -1;
      });
      if (pointer) setTimeout(function () { if (steps[current].dataset.step === 'type' && valid(current)) go(current + 1); }, 260);
    });
  });
  // Demande de rendez-vous après le résultat
  var rdv = root.querySelector('#est-rdv');
  if (rdv) {
    var actions = root.querySelector('.result-actions'), rdvErr = actions.querySelector('.form-err'), rdvLabel = rdv.innerHTML;
    rdv.addEventListener('click', function () {
      var d = payload(estimate());
      d.type = 'rendez-vous';
      d.creneau = val('creneau');
      rdv.disabled = true;
      rdv.setAttribute('aria-busy', 'true');
      rdv.textContent = 'Envoi en cours…';
      actions.classList.remove('has-err');
      window.sendLead(d).then(function () {
        actions.innerHTML =
          '<div class="send-status ok" role="status" tabindex="-1"><span class="tick" aria-hidden="true">✓</span><span><strong>C’est noté.</strong> Je vous appelle ' +
          esc(d.creneau ? d.creneau.toLowerCase() : 'sous 24 h ouvrées') + ' pour convenir d’une visite.</span></div>';
        actions.firstChild.focus();
      }).catch(function () {
        rdvErr.textContent = 'La demande n’a pas pu partir (connexion interrompue). Réessayez' + (TEL ? ' ou appelez-moi au ' + TEL : '') + '.';
        actions.classList.add('has-err');
        rdv.disabled = false;
        rdv.removeAttribute('aria-busy');
        rdv.innerHTML = rdvLabel;
      });
    });
  }
  go(0);
})();
