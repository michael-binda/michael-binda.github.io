/* Comportements communs à toutes les pages : animations, menu, formulaires, galerie. */
(function () {
  'use strict';
  var SITE = window.SITE || {};
  document.documentElement.classList.remove('no-js');

  /* --- Provenance du visiteur (?src=flyer, ?src=google…), gardée pendant la visite --- */
  var provenance = '';
  try {
    var params = new URLSearchParams(location.search);
    provenance = (params.get('src') || params.get('utm_source') || (params.get('fbclid') ? 'facebook' : '') ||
      (params.get('gclid') ? 'google-ads' : '')).replace(/[^\w-]/g, '').slice(0, 30);
    if (provenance) sessionStorage.setItem('provenance', provenance);
    else provenance = sessionStorage.getItem('provenance') || '';
  } catch (e) { /* navigateur sans stockage : pas de provenance */ }

  /* --- Envoi d'un lead (vers le script Google relié à la feuille de calcul) --- */
  window.sendLead = function (data) {
    data.date = new Date().toISOString();
    data.page = location.pathname + (provenance ? ' (via ' + provenance + ')' : '');
    if (!SITE.leadEndpoint) {
      // Mode démonstration : aucun point de réception n'est encore configuré.
      console.info('[lead non envoyé : lead_endpoint vide dans config.json]', data);
      return Promise.resolve();
    }
    return fetch(SITE.leadEndpoint, {
      method: 'POST',
      mode: 'no-cors',
      keepalive: true, // la demande part même si la personne quitte la page aussitôt
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(data)
    });
  };

  /* --- En-tête et menu mobile --- */
  var header = document.querySelector('.header');
  if (header) {
    var onScroll = function () { header.classList.toggle('scrolled', window.scrollY > 8); };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }
  var burger = document.querySelector('.burger');
  if (burger) {
    burger.addEventListener('click', function () {
      var open = document.body.classList.toggle('nav-open');
      burger.setAttribute('aria-expanded', open);
    });
  }

  /* --- Apparitions au défilement, compteurs, barres --- */
  var countUp = function (el) {
    var target = parseFloat(el.dataset.count), start = performance.now(), dur = 1600;
    var fmt = function (n) { return Math.round(n).toLocaleString('fr-FR'); };
    (function tick(now) {
      var t = Math.min(1, (now - start) / dur), eased = 1 - Math.pow(1 - t, 3);
      el.textContent = fmt(target * eased) + (el.dataset.suffix || '');
      if (t < 1) requestAnimationFrame(tick);
    })(start);
  };
  window.countUp = countUp;

  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add('in');
        e.target.querySelectorAll('[data-count]').forEach(countUp);
        if (e.target.dataset.count) countUp(e.target);
        io.unobserve(e.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    document.querySelectorAll('.reveal').forEach(function (el) { io.observe(el); });
  } else {
    document.querySelectorAll('.reveal').forEach(function (el) { el.classList.add('in'); });
  }

  /* --- Formulaires de contact / visite --- */
  document.querySelectorAll('form[data-lead]').forEach(function (form) {
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var box = form.closest('.lead-box') || form.parentNode;
      var data = { type: form.dataset.lead };
      new FormData(form).forEach(function (v, k) { data[k] = v; });
      if (data.site_web) return;           // piège à robots
      delete data.site_web;
      var btn = form.querySelector('button[type=submit]');
      btn.disabled = true;
      box.classList.remove('has-err');
      window.sendLead(data).then(function () {
        box.classList.add('sent');
      }).catch(function () {
        box.classList.add('has-err');
        btn.disabled = false;
      });
    });
  });

  /* --- Filtres de la page des biens --- */
  var chips = document.querySelectorAll('.chip[data-filter]');
  if (chips.length) {
    chips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        chips.forEach(function (c) { c.classList.toggle('on', c === chip); });
        var f = chip.dataset.filter, n = 0;
        document.querySelectorAll('#biens .card').forEach(function (card) {
          var show = f === 'tous' || card.dataset.type === f || card.dataset.tag === f;
          card.classList.toggle('hidden', !show);
          if (show) { n++; card.classList.add('in'); }
        });
        var empty = document.getElementById('biens-vide');
        if (empty) empty.hidden = n > 0;
      });
    });
  }

  /* --- Galerie plein écran --- */
  var gallery = document.querySelector('.gallery');
  if (gallery) {
    var photos = JSON.parse(gallery.dataset.photos), i = 0;
    var lb = document.createElement('div');
    lb.className = 'lightbox';
    lb.innerHTML = '<button class="lb-close" aria-label="Fermer">✕</button><button class="lb-prev" aria-label="Photo précédente">‹</button>' +
      '<img alt=""><button class="lb-next" aria-label="Photo suivante">›</button><span class="lb-n"></span>';
    document.body.appendChild(lb);
    var img = lb.querySelector('img'), n = lb.querySelector('.lb-n');
    var show = function (k) {
      i = (k + photos.length) % photos.length;
      img.src = photos[i];
      n.textContent = (i + 1) + ' / ' + photos.length;
    };
    var close = function () { lb.classList.remove('open'); };
    gallery.querySelectorAll('button').forEach(function (b, k) {
      b.addEventListener('click', function () { show(k); lb.classList.add('open'); });
    });
    lb.querySelector('.lb-close').addEventListener('click', close);
    lb.querySelector('.lb-prev').addEventListener('click', function () { show(i - 1); });
    lb.querySelector('.lb-next').addEventListener('click', function () { show(i + 1); });
    lb.addEventListener('click', function (e) { if (e.target === lb) close(); });
    document.addEventListener('keydown', function (e) {
      if (!lb.classList.contains('open')) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowLeft') show(i - 1);
      if (e.key === 'ArrowRight') show(i + 1);
    });
  }
})();
