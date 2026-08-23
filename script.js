(() => {
  const SOURCE_W = 3840;
  const SOURCE_H = 2160;

  const intro = document.getElementById('intro');
  const loader = document.getElementById('loader');
  const hero = document.getElementById('hero');
  const introVideo = document.getElementById('introVideo');
  const heroVideo = document.getElementById('heroVideo');
  const enterHotspot = document.getElementById('enterHotspot');
  const loaderCounter = document.getElementById('loaderCounter');
  const loaderBar = document.getElementById('loaderBar');
  const liveDate = document.getElementById('liveDate');
  const liveTime = document.getElementById('liveTime');
  const seekBar = document.getElementById('seekBar');
  const seekFill = document.getElementById('seekFill');
  const seekThumb = document.getElementById('seekThumb');
  const prevButton = document.getElementById('prevButton');
  const nextButton = document.getElementById('nextButton');
  const playButton = document.getElementById('playButton');
  const pauseIcon = document.getElementById('pauseIcon');
  const playIcon = document.getElementById('playIcon');
  const flowerHotspot = document.getElementById('flowerHotspot');
  const mobileFlower = document.getElementById('mobileFlower');
  const flowerLayer = document.getElementById('flowerLayer');
  const musicStatus = document.getElementById('musicStatus');

  /*
    MUSIC ENGINE
    ------------
    Instead of a six-item hard-coded Spotify list, the site now loads the
    public Apple/iTunes catalogue for Billie Eilish and plays the official
    previewUrl clips returned by Apple. No Spotify/Apple account is required.

    Multiple storefronts are queried because preview availability can vary by
    country. Results are merged and deduplicated by song title.
  */
  const audio = new Audio();
  audio.preload = 'auto';
  audio.volume = 0.92;

  let playlist = [];
  let currentTrack = 0;
  let started = false;
  let playing = false;
  let lastPosition = 0;
  let lastDuration = 0;
  let statusTimer = null;
  let catalogueReady = false;
  let catalogueFailed = false;
  let skipOnErrorCount = 0;

  function mapElements() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scale = Math.max(vw / SOURCE_W, vh / SOURCE_H);
    const renderedW = SOURCE_W * scale;
    const renderedH = SOURCE_H * scale;
    const offsetX = (vw - renderedW) / 2;
    const offsetY = (vh - renderedH) / 2;

    document.querySelectorAll('[data-x][data-y][data-w][data-h]').forEach(el => {
      if (el.id === 'playerPanel' && matchMedia('(max-width: 900px) and (orientation: portrait)').matches) return;
      const x = Number(el.dataset.x) / 100 * SOURCE_W;
      const y = Number(el.dataset.y) / 100 * SOURCE_H;
      const w = Number(el.dataset.w) / 100 * SOURCE_W;
      const h = Number(el.dataset.h) / 100 * SOURCE_H;
      el.style.left = `${offsetX + x * scale}px`;
      el.style.top = `${offsetY + y * scale}px`;
      el.style.width = `${w * scale}px`;
      el.style.height = `${h * scale}px`;
    });
  }

  function setScreen(next) {
    [intro, loader, hero].forEach(s => s.classList.remove('is-active'));
    next.classList.add('is-active');
  }

  function formatCounter(n) {
    return n < 10 ? `0${n}` : String(n);
  }

  function runLoader(duration = 1900) {
    const start = performance.now();
    return new Promise(resolve => {
      const tick = now => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        const n = Math.min(100, Math.floor(eased * 100));
        loaderCounter.textContent = formatCounter(n);
        loaderBar.style.width = `${eased * 100}%`;
        if (t < 1) requestAnimationFrame(tick);
        else {
          loaderCounter.textContent = '100';
          loaderBar.style.width = '100%';
          setTimeout(resolve, 180);
        }
      };
      requestAnimationFrame(tick);
    });
  }

  function updateClock() {
    const now = new Date();
    const dateParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'long'
    }).formatToParts(now);
    const day = dateParts.find(p => p.type === 'day')?.value || '';
    const month = dateParts.find(p => p.type === 'month')?.value || '';
    liveDate.textContent = `${day} ${month}`;
    liveTime.textContent = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hour12: false
    }).format(now);
  }

  function setPlayVisual(isPlaying) {
    playing = isPlaying;
    pauseIcon.classList.toggle('is-hidden', !isPlaying);
    playIcon.classList.toggle('is-hidden', isPlaying);
    playButton.setAttribute('aria-label', isPlaying ? 'Pause Billie Eilish' : 'Play Billie Eilish');
  }

  function updateProgress(positionSeconds = 0, durationSeconds = 0) {
    lastPosition = Math.max(0, Number(positionSeconds) || 0);
    lastDuration = Math.max(0, Number(durationSeconds) || 0);
    const p = lastDuration > 0 ? Math.min(1, Math.max(0, lastPosition / lastDuration)) : 0;
    seekFill.style.width = `${p * 100}%`;
    seekThumb.style.left = `${p * 100}%`;
  }

  function showStatus(text, ms = 1700) {
    clearTimeout(statusTimer);
    musicStatus.textContent = text;
    musicStatus.classList.add('show');
    statusTimer = setTimeout(() => musicStatus.classList.remove('show'), ms);
  }

  function normalizedTitle(title) {
    return String(title || '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .replace(/[’']/g, '')
      .trim();
  }

  function jsonpSearch(country) {
    return new Promise((resolve, reject) => {
      const callbackName = `__billieCatalogue_${country}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const script = document.createElement('script');
      let done = false;

      const cleanup = () => {
        if (script.parentNode) script.parentNode.removeChild(script);
        try { delete window[callbackName]; } catch (_) { window[callbackName] = undefined; }
      };

      const timeout = setTimeout(() => {
        if (done) return;
        done = true;
        cleanup();
        reject(new Error(`Apple catalogue timed out for ${country}`));
      }, 9000);

      window[callbackName] = payload => {
        if (done) return;
        done = true;
        clearTimeout(timeout);
        cleanup();
        resolve(Array.isArray(payload?.results) ? payload.results : []);
      };

      script.onerror = () => {
        if (done) return;
        done = true;
        clearTimeout(timeout);
        cleanup();
        reject(new Error(`Apple catalogue failed for ${country}`));
      };

      const params = new URLSearchParams({
        term: 'Billie Eilish',
        entity: 'song',
        attribute: 'artistTerm',
        media: 'music',
        limit: '200',
        country,
        callback: callbackName
      });

      script.src = `https://itunes.apple.com/search?${params.toString()}`;
      script.async = true;
      document.head.appendChild(script);
    });
  }

  async function loadCatalogue() {
    const storefronts = ['US', 'GB', 'IN'];
    const batches = await Promise.allSettled(storefronts.map(jsonpSearch));
    const combined = batches.flatMap(result => result.status === 'fulfilled' ? result.value : []);

    const byTitle = new Map();
    for (const item of combined) {
      const artist = String(item?.artistName || '').toLowerCase();
      const title = String(item?.trackName || '').trim();
      const previewUrl = String(item?.previewUrl || '').trim();

      if (!artist.includes('billie eilish') || !title || !previewUrl) continue;

      const key = normalizedTitle(title);
      if (!key || byTitle.has(key)) continue;

      byTitle.set(key, {
        title,
        artist: item.artistName || 'Billie Eilish',
        album: item.collectionName || '',
        previewUrl,
        appleUrl: item.trackViewUrl || item.collectionViewUrl || '',
        artwork: item.artworkUrl100 || ''
      });
    }

    playlist = Array.from(byTitle.values());
    catalogueReady = playlist.length > 0;
    catalogueFailed = !catalogueReady;

    if (catalogueReady) {
      // The API usually returns popular/relevant songs first. Keep that order,
      // but make the first track deterministic when BIRDS OF A FEATHER exists.
      const preferred = playlist.findIndex(t => normalizedTitle(t.title) === 'birds of a feather');
      if (preferred > 0) {
        const [track] = playlist.splice(preferred, 1);
        playlist.unshift(track);
      }

      currentTrack = Math.min(currentTrack, playlist.length - 1);
      primeCurrentTrack();
      showStatus(`${playlist.length} Billie previews loaded`, 2400);

      // If the user has already entered while the catalogue was loading,
      // make a best-effort start as soon as the first preview becomes available.
      if (started && hero.classList.contains('is-active') && audio.paused) {
        playCurrent(false);
      }
    } else {
      showStatus('Could not load the Billie preview catalogue. Check your connection.', 4200);
    }

    return playlist;
  }

  function primeCurrentTrack() {
    if (!playlist.length) return;
    const track = playlist[currentTrack];
    if (!track?.previewUrl) return;
    if (audio.src !== track.previewUrl) {
      audio.src = track.previewUrl;
      audio.load();
      updateProgress(0, 0);
    }
  }

  function playCurrent(fromUser = false) {
    if (!catalogueReady || !playlist.length) {
      showStatus(catalogueFailed ? 'Billie previews are unavailable right now.' : 'Loading Billie previews…', 2200);
      return;
    }

    primeCurrentTrack();
    const track = playlist[currentTrack];
    const attempt = audio.play();

    if (attempt && typeof attempt.catch === 'function') {
      attempt.catch(() => {
        setPlayVisual(false);
        if (!fromUser) showStatus('Tap play to start the Billie preview.', 2600);
      });
    }

    showStatus(track.title);
  }

  function loadCurrentTrack(shouldPlay = true, fromUser = false) {
    if (!playlist.length) return;
    const track = playlist[currentTrack];
    audio.pause();
    audio.src = track.previewUrl;
    audio.load();
    updateProgress(0, 0);
    showStatus(track.title);

    if (shouldPlay) {
      const playWhenReady = () => {
        audio.removeEventListener('canplay', playWhenReady);
        playCurrent(fromUser);
      };
      audio.addEventListener('canplay', playWhenReady, { once: true });

      // Many preview files are playable immediately, so don't wait solely on canplay.
      setTimeout(() => {
        if (audio.paused && audio.readyState >= 2) playCurrent(fromUser);
      }, 120);
    }
  }

  function changeTrack(direction, fromUser = true) {
    if (!playlist.length) {
      showStatus('Loading Billie previews…', 1800);
      return;
    }
    currentTrack = (currentTrack + direction + playlist.length) % playlist.length;
    skipOnErrorCount = 0;
    loadCurrentTrack(true, fromUser);
  }

  async function startExperience() {
    if (started) return;
    started = true;
    enterHotspot.disabled = true;

    // If the catalogue has already loaded (normally it has by the time the
    // intro is tapped), start audio *inside the user's click gesture* so
    // browser autoplay policies do not interfere.
    if (catalogueReady && playlist.length) playCurrent(true);

    setScreen(loader);
    introVideo.pause();
    heroVideo.currentTime = 0;

    try { heroVideo.load(); } catch (_) {}

    await runLoader();
    setScreen(hero);
    mapElements();
    try { await heroVideo.play(); } catch (_) {}

    if (!catalogueReady) {
      showStatus('Loading Billie previews…', 2100);
      cataloguePromise.then(() => {
        if (catalogueReady && audio.paused) playCurrent(false);
      });
    }
  }

  function burstFlowers(originEvent) {
    const rect = hero.getBoundingClientRect();
    let ox = rect.width * .94;
    let oy = rect.height * .82;
    if (originEvent && 'clientX' in originEvent && originEvent.clientX) {
      ox = originEvent.clientX;
      oy = originEvent.clientY;
    }
    const count = window.innerWidth < 700 ? 42 : 68;
    const glyphs = ['✿', '❀', '✾', '❁', '✽'];
    const colors = ['#f3dedc', '#d59a9c', '#a3262b', '#7c0b10', '#f1c7cb'];

    for (let i = 0; i < count; i++) {
      const el = document.createElement('span');
      el.className = 'flower';
      el.textContent = glyphs[Math.floor(Math.random() * glyphs.length)];
      const angle = Math.random() * Math.PI * 2;
      const distance = Math.max(rect.width, rect.height) * (.18 + Math.random() * .72);
      const dx = Math.cos(angle) * distance;
      const dy = Math.sin(angle) * distance - rect.height * (.05 + Math.random() * .22);
      el.style.setProperty('--x', `${ox}px`);
      el.style.setProperty('--y', `${oy}px`);
      el.style.setProperty('--dx', `${dx}px`);
      el.style.setProperty('--dy', `${dy}px`);
      el.style.setProperty('--size', `${12 + Math.random() * 30}px`);
      el.style.setProperty('--dur', `${1050 + Math.random() * 1150}ms`);
      el.style.setProperty('--r0', `${Math.random() * 120 - 60}deg`);
      el.style.setProperty('--r1', `${Math.random() * 720 - 360}deg`);
      el.style.setProperty('--c', colors[Math.floor(Math.random() * colors.length)]);
      flowerLayer.appendChild(el);
      setTimeout(() => el.remove(), 2400);
    }
  }

  enterHotspot.addEventListener('click', startExperience);
  flowerHotspot.addEventListener('click', burstFlowers);
  mobileFlower.addEventListener('click', burstFlowers);

  playButton.addEventListener('click', () => {
    if (!catalogueReady || !playlist.length) {
      showStatus(catalogueFailed ? 'Billie previews are unavailable right now.' : 'Loading Billie previews…', 2000);
      return;
    }

    if (audio.paused) playCurrent(true);
    else audio.pause();
  });

  prevButton.addEventListener('click', () => changeTrack(-1, true));
  nextButton.addEventListener('click', () => changeTrack(1, true));

  seekBar.addEventListener('click', e => {
    if (!lastDuration || !Number.isFinite(audio.duration)) return;
    const rect = seekBar.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    audio.currentTime = audio.duration * ratio;
    updateProgress(audio.currentTime, audio.duration);
  });

  audio.addEventListener('play', () => setPlayVisual(true));
  audio.addEventListener('pause', () => setPlayVisual(false));
  audio.addEventListener('loadedmetadata', () => updateProgress(audio.currentTime, audio.duration));
  audio.addEventListener('durationchange', () => updateProgress(audio.currentTime, audio.duration));
  audio.addEventListener('timeupdate', () => updateProgress(audio.currentTime, audio.duration));
  audio.addEventListener('ended', () => changeTrack(1, false));
  audio.addEventListener('error', () => {
    if (!playlist.length || skipOnErrorCount >= Math.min(playlist.length, 8)) {
      showStatus('This preview is unavailable. Try next.', 2200);
      skipOnErrorCount = 0;
      return;
    }
    skipOnErrorCount += 1;
    currentTrack = (currentTrack + 1) % playlist.length;
    loadCurrentTrack(true, false);
  });

  window.addEventListener('resize', mapElements, { passive: true });
  window.addEventListener('orientationchange', () => setTimeout(mapElements, 120));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && hero.classList.contains('is-active')) updateClock();
  });

  setPlayVisual(false);
  updateClock();
  setInterval(updateClock, 1000);
  mapElements();

  // Begin loading the Billie catalogue as soon as the intro appears so it is
  // usually ready before the visitor taps the play button.
  const cataloguePromise = loadCatalogue().catch(() => {
    catalogueReady = false;
    catalogueFailed = true;
    showStatus('Could not load Billie previews. Check your connection.', 4200);
    return [];
  });

  introVideo.play().catch(() => {});
})();
