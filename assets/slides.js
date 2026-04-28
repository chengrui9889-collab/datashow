// Slides & Fullscreen controller
(function () {
  const totalSlides = 2;
  let currentSlide = 0;

  const q = (sel) => document.querySelector(sel);
  const slidesEl = q('.slides');
  const indicatorEl = q('#pageIndicator');
  const headerEl = q('.header');

  function applySlide() {
    if (slidesEl) slidesEl.style.transform = `translateX(-${currentSlide * 50}%)`;
    if (indicatorEl) indicatorEl.textContent = `${currentSlide + 1} / ${totalSlides}`;
  }

  function nextSlide() {
    currentSlide = (currentSlide + 1) % totalSlides;
    applySlide();
  }

  function prevSlide() {
    currentSlide = (currentSlide - 1 + totalSlides) % totalSlides;
    applySlide();
  }

  function syncHeaderHeight() {
    const h = headerEl ? headerEl.offsetHeight : 0;
    document.documentElement.style.setProperty('--header-h', `${h}px`);
    const outer = document.querySelector('.slides-outer');
    if (outer) outer.style.paddingTop = `${h}px`;
  }

  function fixHeader() {
    if (!headerEl) return;
    headerEl.style.position = 'fixed';
    headerEl.style.top = '0';
    headerEl.style.left = '0';
    headerEl.style.right = '0';
    headerEl.style.zIndex = '1000';
  }

  function setFullscreenClass(isFs) {
    document.body.classList.toggle('is-fullscreen', !!isFs);
    // 始终隐藏滚动条，禁止滚动
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
  }

  function setupKeyboard() {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        nextSlide();
      } else if (e.key === 'ArrowLeft') {
        prevSlide();
      } else if (e.key === 'Escape') {
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen();
        }
      }
    });
  }

  function setupFullscreen() {
    document.addEventListener('fullscreenchange', () => {
      setFullscreenClass(!!document.fullscreenElement);
      syncHeaderHeight();
    });
  }

  function setupAutoPlay() {
    setInterval(nextSlide, 8000);
  }

  // 人员作业量及目标完成度自动滚动：到底停2秒后回到顶部继续滚
  function setupPeopleAutoScroll() {
    const scroller = document.querySelector('.people-bars .scroll');
    if (!scroller) return;

    // 防重入
    if (scroller.dataset.autoScrollInit === '1') return;
    scroller.dataset.autoScrollInit = '1';

    let paused = false;
    let rafId = null;
    const speed = 18; // 像素/秒，目标速度 18 px/s
    let lastTs = performance.now();

    const loop = () => {
      if (paused) {
        rafId = requestAnimationFrame(loop);
        return;
      }

      const now = performance.now();
      const dt = (now - lastTs) / 1000; // 秒
      // 防止长时间卡顿导致一次跳太多，最大步长按 50ms 计算
      const step = speed * Math.min(dt, 0.05);
      scroller.scrollTop += step;
      lastTs = now;
      const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
      if (atBottom) {
        paused = true;
        setTimeout(() => {
          // 回到顶部重新开始
          scroller.scrollTo({ top: 0, behavior: 'instant' });
          paused = false;
        }, 3000);
      }
      rafId = requestAnimationFrame(loop);
    };

    // 如果内容高度变化，重新校准滚动位置
    const ro = new ResizeObserver(() => {
      // 如果滚动位置超过新高度，归零
      if (scroller.scrollTop + scroller.clientHeight > scroller.scrollHeight) {
        scroller.scrollTop = 0;
      }
    });
    ro.observe(scroller);

    // 启动循环
    loop();

    // 可选：在页面隐藏或切换时暂停（简单处理，不引入复杂状态）
    document.addEventListener('visibilitychange', () => {
      paused = document.hidden;
    });
  }

  function init() {
    fixHeader();
    syncHeaderHeight();
    const outer = document.querySelector('.slides-outer');
    if (outer) outer.style.overflow = 'hidden';
    if (slidesEl) {
      slidesEl.style.display = 'flex';
      // 动画时长增加0.5秒：从400ms改为900ms
      slidesEl.style.transition = 'transform 900ms ease';
      slidesEl.style.willChange = 'transform';
      slidesEl.style.width = '200%';
    }
    document.querySelectorAll('.slide').forEach((s) => {
      s.style.width = '50%';
      s.style.boxSizing = 'border-box';
    });
    // 页面层面禁止滚动
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    applySlide();
    setupKeyboard();
    setupFullscreen();
    setupAutoPlay();
    setupPeopleAutoScroll();
    window.addEventListener('resize', syncHeaderHeight);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();