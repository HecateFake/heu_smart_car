/* ================================================================
 * 顶部玻璃壳脚本（重构第一步）
 *  - 在 <head> 里同步执行：给 <html> 打 jh-js，区块入场才允许先隐藏，
 *    关掉脚本时页面内容照样可见
 *  - 导航加载条：站内跳转时点亮，pageshow 复位
 *  - 移动菜单：<details> 本身无 JS 可用；这里只补 aria-expanded / Esc / 点外部关闭
 *  - 视差兜底：仅当浏览器不支持 animation-timeline（或 ?parallax=js）时启用，
 *    rAF + translate3d，只给视口内元素加，移动端只留背景层，reduce 时全关
 * 玻璃本身是纯 CSS，这里任何一行都不参与玻璃的显示。
 * ================================================================ */
(function () {
  'use strict';

  var root = document.documentElement;
  root.classList.add('jh-js');
  if (/[?&]fx=off\b/.test(location.search)) root.setAttribute('data-fx', 'off');

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  /* ---------------- 导航加载条 ---------------- */
  function initBusy(nav) {
    nav.addEventListener('click', function (event) {
      var a = event.target.closest('a[href]');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      var url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;                 // 中转站等外链不点亮
      if (url.pathname === location.pathname) return;             // 当前页不点亮
      nav.setAttribute('data-busy', 'true');
      nav.setAttribute('aria-busy', 'true');
    });
    window.addEventListener('pageshow', function () {
      nav.setAttribute('data-busy', 'false');
      nav.removeAttribute('aria-busy');
    });
  }

  /* ---------------- 移动菜单 ---------------- */
  function initMenu(nav) {
    var menu = nav.querySelector('.jh-menu');
    if (!menu) return;
    var toggle = menu.querySelector('.jh-menu-toggle');
    var sync = function () { toggle.setAttribute('aria-expanded', menu.open ? 'true' : 'false'); };
    menu.addEventListener('toggle', sync);
    sync();
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && menu.open) { menu.open = false; toggle.focus(); }
    });
    document.addEventListener('click', function (event) {
      if (menu.open && !menu.contains(event.target)) menu.open = false;
    });
  }

  /* ---------------- 视差兜底 ---------------- */
  function initParallax() {
    var forced = /[?&]parallax=js\b/.test(location.search);
    var supported = !!(window.CSS && CSS.supports &&
      CSS.supports('animation-timeline', 'view()') && CSS.supports('animation-timeline', 'scroll()'));
    if (root.getAttribute('data-fx') === 'off') return;
    if (reduced.matches) return;
    if (supported && !forced) return;                            // 交给 CSS scroll-driven

    root.setAttribute('data-parallax', 'js');

    var bg = document.querySelector('.jh-bg');
    var heroText = document.querySelector('.hero .hero-copy');
    var heroMedia = document.querySelector('.hero .hero-visual');
    var cards = Array.prototype.slice.call(document.querySelectorAll('.g-item img'));
    var visible = [];
    var ticking = false;

    var isMobile = function () { return window.innerWidth <= 768; };

    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          var i = visible.indexOf(entry.target);
          if (entry.isIntersecting && i < 0) visible.push(entry.target);
          if (!entry.isIntersecting && i >= 0) visible.splice(i, 1);
        });
        queue();
      });
      cards.forEach(function (el) { io.observe(el); });
    } else {
      visible = cards.slice();
    }

    function clear() {
      [bg, heroText, heroMedia].concat(cards).forEach(function (el) {
        if (el) el.style.transform = '';
      });
    }

    function apply() {
      ticking = false;
      var y = window.scrollY || window.pageYOffset || 0;
      var vh = window.innerHeight;
      var max = Math.max(1, document.documentElement.scrollHeight - vh);

      /* 1) 背景层：最慢 */
      if (bg) bg.style.transform = 'translate3d(0,' + (-48 + 96 * Math.min(1, Math.max(0, y / max))).toFixed(1) + 'px,0)';

      if (isMobile()) {                                          /* 移动端只留背景层 */
        if (heroText) heroText.style.transform = '';
        if (heroMedia) heroMedia.style.transform = '';
        cards.forEach(function (el) { el.style.transform = ''; });
        return;
      }

      /* 2) hero 文字与图片错开（只在 hero 还在视口里时动） */
      var hero = heroText && heroText.closest('.hero');
      var inView = hero && hero.getBoundingClientRect().bottom > 0;
      var hp = inView ? Math.min(1, Math.max(0, y / vh)) : 1;
      if (heroText) heroText.style.transform = 'translate3d(0,' + (-28 * hp).toFixed(1) + 'px,0)';
      if (heroMedia) heroMedia.style.transform = 'translate3d(0,' + (36 * hp).toFixed(1) + 'px,0)';

      /* 3) 卡片图片 ±12px，只给视口内元素加 */
      visible.forEach(function (el) {
        var r = el.getBoundingClientRect();
        var p = Math.min(1, Math.max(0, (vh - r.top) / (vh + r.height)));
        el.style.transform = 'translate3d(0,' + (12 - 24 * p).toFixed(1) + 'px,0)';
      });
    }

    function queue() {
      if (!ticking) { ticking = true; requestAnimationFrame(apply); }
    }

    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    if (reduced.addEventListener) {
      reduced.addEventListener('change', function () {
        if (reduced.matches) { clear(); root.removeAttribute('data-parallax'); }
      });
    }
    apply();
  }

  ready(function () {
    var nav = document.querySelector('.jh-nav');
    if (!nav) return;
    initBusy(nav);
    initMenu(nav);
    initParallax();
  });
})();
