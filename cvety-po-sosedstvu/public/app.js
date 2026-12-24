/* Цветы по соседству: пошаговая форма объявления, подготовка фотографии, движение и индикаторы загрузки.
   Без скрипта сайт тоже работает. */
(function () {
  'use strict';
  document.documentElement.classList.add('js');

  var MAX_SIDE = 1600;
  var MAX_ORIGINAL = 14 * 1024 * 1024;

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  /** Уменьшает фотографию, чтобы она быстро отправлялась даже по слабой связи. */
  function shrinkPhoto(file) {
    function draw(source, w, h) {
      var k = Math.min(1, MAX_SIDE / Math.max(w, h));
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * k));
      canvas.height = Math.max(1, Math.round(h * k));
      var c = canvas.getContext('2d');
      c.fillStyle = '#fff';
      c.fillRect(0, 0, canvas.width, canvas.height);
      c.drawImage(source, 0, 0, canvas.width, canvas.height);
      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (b) { b ? resolve(b) : reject(new Error('toBlob')); }, 'image/jpeg', 0.85);
      });
    }
    function viaImage() {
      return new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(file);
        var img = new Image();
        img.onload = function () {
          draw(img, img.naturalWidth, img.naturalHeight).then(resolve, reject).then(function () { URL.revokeObjectURL(url); });
        };
        img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('decode')); };
        img.src = url;
      });
    }
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).then(function (bmp) {
        return draw(bmp, bmp.width, bmp.height).then(function (b) { if (bmp.close) bmp.close(); return b; });
      }).catch(viaImage);
    }
    return viaImage();
  }

  function digits(s) { return String(s || '').replace(/\D/g, ''); }

  function phoneOk(s) {
    var d = digits(s);
    var ten = d.length === 11 && (d[0] === '7' || d[0] === '8') ? d.slice(1) : d.length === 10 && d.slice(0, 2) !== '89' ? d : '';
    return /^[3489]\d{9}$/.test(ten) && !/^(\d)\1{9}$/.test(ten);
  }

  function parsePrice(s) {
    var t = String(s || '').toLowerCase().replace(/[\s\u00A0]/g, '').replace(/(рублей|рубля|рубль|руб\.?|р\.?|₽)$/, '').replace(/[.,]0{1,2}$/, '');
    return /^\d{1,9}$/.test(t) ? Number(t) : null;
  }

  function formatPrice(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0') + '\u00A0₽'; }

  // ── Движение и индикаторы загрузки ─────────────────────────────────────────
  var calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var veil = null, navbar = null, veilTimer = 0, barTimer = 0, giveUpTimer = 0;

  function spinner() {
    var s = document.createElement('span');
    s.className = 'spinner';
    s.setAttribute('aria-hidden', 'true');
    return s;
  }
  /** Кружок ожидания на кнопке, пока идёт отправка. */
  function busy(btn, on) {
    if (!btn) return;
    var old = btn.querySelector('.spinner');
    if (old) old.remove();
    btn.classList.toggle('is-busy', !!on);
    if (on) btn.insertBefore(spinner(), btn.firstChild);
  }
  function flower() {
    var petals = '';
    for (var i = 0; i < 6; i++) petals += '<ellipse rx="11" ry="21" cy="-25" fill="' + (i % 2 ? '#dd9167' : '#c56a3e') + '" transform="rotate(' + i * 60 + ')"/>';
    return '<svg viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">' + petals + '<circle r="11" fill="#efb548"/></svg>';
  }
  /** Показывает, что страница загружается: сразу полоска сверху, а если ждать долго — цветок на весь экран. */
  function loading(on) {
    clearTimeout(veilTimer); clearTimeout(barTimer); clearTimeout(giveUpTimer);
    if (!on) {
      if (veil) veil.classList.remove('on');
      if (navbar) navbar.classList.remove('on');
      Array.prototype.forEach.call(document.querySelectorAll('.is-going'), function (el) { el.classList.remove('is-going'); });
      return;
    }
    if (!veil || !veil.isConnected) {
      veil = document.createElement('div');
      veil.className = 'veil';
      veil.setAttribute('role', 'status');
      veil.innerHTML = flower() + '<span>Загружаем…</span>';
      veil.addEventListener('click', function () { loading(false); });
      navbar = document.createElement('div');
      navbar.className = 'navbar';
      document.body.appendChild(navbar);
      document.body.appendChild(veil);
    }
    barTimer = setTimeout(function () { navbar.classList.add('on'); }, 120);
    veilTimer = setTimeout(function () { veil.classList.add('on'); }, 900);
    giveUpTimer = setTimeout(function () { loading(false); }, 15000); // страница так и не открылась — не держим человека за завесой
  }

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
    var href = a.getAttribute('href');
    if (!href || href.charAt(0) !== '/') return; // «tel:» и «#main» страницу не меняют
    a.classList.add('is-going');
    loading(true);
  });
  document.addEventListener('submit', function (e) {
    if (e.defaultPrevented || e.target.id === 'new-form') return; // у пошаговой формы свой индикатор
    busy(e.target.querySelector('button[type="submit"]'), true);
    loading(true);
  });

  /** Пока фотография грузится, на её месте переливается заглушка; потом фотография мягко проявляется. */
  function watchImages() {
    Array.prototype.forEach.call(document.querySelectorAll('.lcard-img, .listing .photo img, .my-img'), function (img) {
      if (img.complete) return;
      img.classList.add('is-loading');
      var done = function () { img.classList.remove('is-loading'); img.classList.add('is-loaded'); };
      img.addEventListener('load', done);
      img.addEventListener('error', done);
    });
  }

  /** То, что ниже экрана, проявляется, когда до него долистали (или перескочили через него). */
  var revealQueued = false;
  function revealNow() {
    revealQueued = false;
    var edge = window.innerHeight * 0.94;
    Array.prototype.forEach.call(document.querySelectorAll('.reveal:not(.in)'), function (el) {
      if (el.getBoundingClientRect().top < edge) el.classList.add('in');
    });
  }
  function revealSoon() {
    if (revealQueued) return;
    revealQueued = true;
    (window.requestAnimationFrame || setTimeout)(revealNow);
  }
  function revealOnScroll() {
    if (calm) return;
    var edge = window.innerHeight * 0.96;
    Array.prototype.forEach.call(document.querySelectorAll('main > *, .lgrid > li, .tip-tile, .mylist > li, .choices > li, .more > .btn'), function (el) {
      if (el.id === 'new-form' || el.getBoundingClientRect().top < edge) return;
      el.classList.add('reveal');
    });
  }
  if (!calm) {
    window.addEventListener('scroll', revealSoon, { passive: true });
    window.addEventListener('resize', revealSoon);
    document.addEventListener('focusin', revealSoon);
  }

  /** «Объявление опубликовано»: сверху один раз падают лепестки. */
  function petals() {
    if (calm || !document.querySelector('.hero-done')) return;
    var box = document.createElement('div');
    box.className = 'petals';
    box.setAttribute('aria-hidden', 'true');
    var colors = ['#dc7890', '#f1aab9', '#c56a3e', '#efb548', '#8566bd', '#78b06c'];
    for (var i = 0; i < 18; i++) {
      var p = document.createElement('span');
      p.className = 'petal fall';
      p.style.left = Math.round(Math.random() * 96) + '%';
      p.style.background = colors[i % colors.length];
      p.style.setProperty('--dx', Math.round(Math.random() * 120 - 60) + 'px');
      p.style.setProperty('--rot', Math.round(Math.random() * 540 - 270) + 'deg');
      p.style.setProperty('--dur', (3.2 + Math.random() * 2.4).toFixed(2) + 's');
      p.style.setProperty('--delay', (Math.random() * 1.3).toFixed(2) + 's');
      box.appendChild(p);
    }
    document.body.appendChild(box);
    setTimeout(function () { box.remove(); }, 8000);
  }

  function initPage() {
    loading(false);
    watchImages();
    revealOnScroll();
    petals();
  }

  function initForm() {
    var form = document.getElementById('new-form');
    if (!form || form.getAttribute('data-ready')) return;
    form.setAttribute('data-ready', '1');
    form.noValidate = true;

    var $ = function (id) { return document.getElementById(id); };
    var steps = {};
    Array.prototype.forEach.call(form.querySelectorAll('.step'), function (f) { steps[f.getAttribute('data-step')] = f; });
    var preset = form.getAttribute('data-preset') || '';
    var progress = $('progress'), errorBox = $('step-error');
    var back = $('back'), next = $('next'), publish = $('publish');
    var photoInput = $('photo'), camInput = $('photo-cam'), preview = $('preview'), photoStatus = $('photo-status');
    var photoBlob = null, photoBusy = false, previewUrl = null, sending = false;
    var current = 'photo';

    function typeValue() {
      var r = form.querySelector('input[name="type"]:checked');
      return r ? r.value : '';
    }
    function order() {
      var list = ['photo', 'title'];
      if (!preset) list.push('type');
      var t = typeValue();
      if (t === 'sell') list.push('price');
      if (t === 'swap') list.push('swap');
      list.push('contact', 'review');
      return list;
    }

    function showError(msg, field) {
      errorBox.textContent = msg;
      errorBox.hidden = false;
      if (field) { field.setAttribute('aria-invalid', 'true'); try { field.focus(); } catch (e) {} }
      errorBox.scrollIntoView({ block: 'center' });
    }
    function clearError() {
      errorBox.hidden = true;
      errorBox.textContent = '';
      Array.prototype.forEach.call(form.querySelectorAll('[aria-invalid]'), function (el) { el.removeAttribute('aria-invalid'); });
    }

    function show(name, opts) {
      var list = order();
      if (list.indexOf(name) < 0) name = list[0];
      current = name;
      Object.keys(steps).forEach(function (k) { steps[k].hidden = k !== name; });
      var i = list.indexOf(name);
      progress.textContent = '';
      list.forEach(function (_, k) {
        var dot = document.createElement('span');
        dot.className = 'dot' + (k < i ? ' done' : k === i ? ' now' : '');
        dot.setAttribute('aria-hidden', 'true');
        progress.appendChild(dot);
      });
      var stepText = document.createElement('span');
      stepText.className = 'vh';
      stepText.textContent = 'Шаг ' + (i + 1) + ' из ' + list.length;
      progress.appendChild(stepText);
      back.hidden = i === 0;
      next.hidden = name === 'review';
      if (name === 'review') fillReview();
      if (!(opts && opts.keepError)) clearError();
      // менять город можно только в самом начале, пока ничего не введено
      var loc = $('loc-inline');
      if (loc) loc.hidden = i !== 0 || !!photoBlob;
      if (!(opts && opts.noScroll)) {
        window.scrollTo(0, 0);
        var legend = steps[name].querySelector('legend');
        if (legend) { legend.setAttribute('tabindex', '-1'); try { legend.focus({ preventScroll: true }); } catch (e) {} }
      }
    }

    /** Проверяет текущий шаг. Возвращает true, если можно идти дальше. */
    function check(name) {
      if (name === 'photo') {
        if (photoBusy) { showError('Фотография ещё готовится. Подождите несколько секунд.'); return false; }
        if (!photoBlob) { showError('Добавьте фотографию растения: нажмите «Сфотографировать» или «Выбрать готовую фотографию».'); return false; }
      }
      if (name === 'title') {
        var title = $('title');
        if (title.value.replace(/\s+/g, ' ').trim().length < 2) { showError('Напишите название растения, например: Фиалка.', title); return false; }
      }
      if (name === 'type' && !typeValue()) {
        showError('Выберите, что вы хотите сделать: продать, обменять или подарить.');
        return false;
      }
      if (name === 'price') {
        var price = $('price'), p = parsePrice(price.value);
        if (p === null) { showError('Напишите цену цифрами, например: 150.', price); return false; }
        if (p === 0) { showError('Цена не может быть ноль. Если хотите отдать бесплатно, вернитесь назад и выберите «Подарить».', price); return false; }
        if (p > 1000000) { showError('Слишком большая цена. Проверьте, нет ли лишних цифр.', price); return false; }
      }
      if (name === 'contact') {
        var district = $('district');
        if (district.tagName === 'SELECT' && !district.value) { showError('Выберите ваш район из списка.', district); return false; }
        var phone = $('phone');
        if (!phoneOk(phone.value)) { showError('Напишите номер телефона полностью, например: 8 912 345-67-89.', phone); return false; }
      }
      return true;
    }

    function fillReview() {
      var box = $('review');
      box.textContent = '';
      if (previewUrl) {
        var img = document.createElement('img');
        img.src = previewUrl;
        img.alt = 'Ваша фотография растения';
        box.appendChild(img);
      }
      function row(label, value) {
        var p = document.createElement('p');
        var b = document.createElement('strong');
        b.textContent = label + ': ';
        p.appendChild(b);
        p.appendChild(document.createTextNode(value));
        box.appendChild(p);
      }
      var t = typeValue();
      row('Растение', $('title').value.trim());
      if (t === 'sell') row('Цена', formatPrice(parsePrice($('price').value)));
      if (t === 'swap') row('Обмен', $('swap_for').value.trim() || 'по договорённости');
      if (t === 'gift') row('Цена', 'бесплатно');
      var city = form.elements.city.value, d = $('district').value.trim();
      row('Место', d ? city + ', ' + d : city);
      row('Телефон', $('phone').value.trim());
    }

    function onPhoto(input) {
      var file = input.files && input.files[0];
      if (!file) return;
      clearError();
      photoBusy = true;
      photoStatus.textContent = '';
      photoStatus.appendChild(spinner());
      photoStatus.appendChild(document.createTextNode('Готовим фотографию… Подождите.'));
      photoStatus.classList.add('busy');
      shrinkPhoto(file).catch(function () {
        // не получилось уменьшить — отправим как есть, если файл не огромный
        if (/^image\//.test(file.type) && file.size <= MAX_ORIGINAL) return file;
        throw new Error('bad photo');
      }).then(function (blob) {
        photoBlob = blob;
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(blob);
        preview.src = previewUrl;
        preview.hidden = false;
        var loc = $('loc-inline');
        if (loc) loc.hidden = true;
        photoStatus.classList.remove('busy');
        photoStatus.textContent = 'Фотография готова';
      }, function () {
        photoStatus.classList.remove('busy');
        photoStatus.textContent = '';
        showError('Не получилось открыть эту фотографию. Пожалуйста, сделайте или выберите другую.');
      }).then(function () {
        photoBusy = false;
        input.value = '';
      });
    }
    photoInput.addEventListener('change', function () { onPhoto(photoInput); });
    camInput.addEventListener('change', function () { onPhoto(camInput); });

    next.addEventListener('click', function () {
      clearError();
      if (!check(current)) return;
      form.setAttribute('data-dir', 'next');
      var list = order();
      show(list[Math.min(list.indexOf(current) + 1, list.length - 1)]);
    });
    back.addEventListener('click', function () {
      form.setAttribute('data-dir', 'back');
      var list = order();
      show(list[Math.max(list.indexOf(current) - 1, 0)]);
    });

    // Enter в поле — это «Дальше», а не отправка недозаполненной формы.
    form.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'BUTTON') return;
      if (e.target.tagName === 'INPUT' && e.target.type === 'radio') return;
      e.preventDefault();
      if (current !== 'review') next.click();
    });

    var FIELD_STEP = { photo: 'photo', title: 'title', description: 'title', type: 'type', price: 'price', swap_for: 'swap', city: 'contact', district: 'contact', phone: 'contact' };
    var FIELD_ORDER = ['photo', 'title', 'description', 'type', 'price', 'swap_for', 'city', 'district', 'phone'];

    function setSending(on) {
      sending = on;
      publish.disabled = on;
      back.disabled = on;
      publish.lastChild.textContent = on ? ' Отправляем… Подождите' : ' Опубликовать';
      busy(publish, on);
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (sending) return;
      clearError();
      var list = order();
      for (var i = 0; i < list.length - 1; i++) {
        if (!check(list[i])) { show(list[i], { keepError: true, noScroll: true }); return; }
      }
      var fd = new FormData(form);
      fd.set('photo', photoBlob, 'photo.jpg');
      if (preset) fd.set('type', preset);
      setSending(true);
      fetch(form.action, { method: 'POST', body: fd, headers: { Accept: 'application/json' }, credentials: 'same-origin' })
        .then(function (r) { return r.json().catch(function () { return { ok: false, formError: 'Не получилось отправить объявление. Попробуйте ещё раз.' }; }); })
        .then(function (data) {
          if (data.ok && data.url) { (window.cvetyGo || function (u) { window.location.assign(u); })(data.url); return; }
          setSending(false);
          var errs = data.errors || {};
          var first = FIELD_ORDER.filter(function (k) { return errs[k]; })[0];
          if (first) {
            if (first === 'photo') { photoBlob = null; preview.hidden = true; photoStatus.textContent = ''; }
            show(FIELD_STEP[first], { keepError: true, noScroll: true });
            showError(errs[first], first === 'photo' || first === 'type' || first === 'city' ? null : $(first));
          } else {
            showError(data.formError || 'Не получилось отправить объявление. Попробуйте ещё раз.');
          }
        })
        .catch(function () {
          setSending(false);
          showError('Нет связи с интернетом. Проверьте связь и нажмите «Опубликовать» ещё раз.');
        });
    });

    // Выбор «продать / обменять / подарить» меняет число шагов — обновим счётчик.
    Array.prototype.forEach.call(form.querySelectorAll('input[name="type"]'), function (r) {
      r.addEventListener('change', function () { if (current === 'type') show('type', { noScroll: true }); });
    });

    // как только человек начал исправлять — убираем сообщение об ошибке
    form.addEventListener('input', clearError);
    form.addEventListener('change', function (e) { if (e.target.type !== 'file') clearError(); });

    photoInput.required = false;
    show('photo', { noScroll: true });
  }

  // Вернулись кнопкой «назад» на уже отправленную форму — открываем её заново, чистой.
  window.addEventListener('pageshow', function (e) {
    if (e.persisted && document.getElementById('new-form')) window.location.reload();
    if (e.persisted) loading(false);
  });

  window.cvetyInitForm = initForm;
  window.cvetyInitPage = initPage;
  ready(initForm);
  ready(initPage);
})();
