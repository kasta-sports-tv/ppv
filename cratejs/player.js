// TVCrate player: РІРёРґРµРѕ (hls), С‚РѕРєРµРЅ РїРѕС‚РѕРєР°, РєРЅРѕРїРєРё, СЃС‡С‘С‚С‡РёРє Р·СЂРёС‚РµР»РµР№, Р±Р°РЅРЅРµСЂРЅР°СЏ СЂРµРєР»Р°РјР°, СЃС‚РѕСЂРѕР¶ Р·Р°РІРёСЃР°РЅРёСЏ.
// РџР°СЂР°РјРµС‚СЂС‹ РѕС‚ PHP: window.PLAYER_CFG (СЃРј. index.php).
(function(){
	// РїР°СЂР°РјРµС‚СЂС‹ РѕС‚ PHP РїСЂРёС…РѕРґСЏС‚ РёР· index.php (window.PLAYER_CFG)
	const CFG = window.PLAYER_CFG || {};
	const video    = document.getElementById('video');
	const wrap     = document.getElementById('wrap');
	const spinner  = document.getElementById('spinner');
	const bigPlay  = document.getElementById('big-play');
	const btnPlay  = document.getElementById('btn-play');
	const icoPl    = document.getElementById('ico-play');
	const icoPa    = document.getElementById('ico-pause');
	const btnMute  = document.getElementById('btn-mute');
	const icoVol   = document.getElementById('ico-vol');
	const icoMut   = document.getElementById('ico-mute');
	const volSlider= document.getElementById('vol-slider');
	const btnFS    = document.getElementById('btn-fs');
	const icoFS    = document.getElementById('ico-fs');
	const icoEFS   = document.getElementById('ico-exitfs');
	const btnPip   = document.getElementById('btn-pip');
	const btnShare = document.getElementById('btn-share');
 	const errEl    = document.getElementById('error');
	const liveBadge= document.getElementById('live-badge');
	const reconn   = document.getElementById('reconn');
	const retryBtn = document.getElementById('err-retry');

	const SHARE_LINK = CFG.shareLink;
	const SHARE_TITLE = CFG.shareTitle;
	const STREAM_LINK = CFG.streamLink;
	let retried = false;
	const STREAM_KEY = CFG.key;
	let SRC = "";
	let curTok = '';
	let tokTimer = null, lastRef = 0;
	const NATIVE = !(window.Hls && Hls.isSupported()) && !!document.createElement('video').canPlayType('application/vnd.apple.mpegurl');
	function setTok(u) { const m = /[?&](token=[^&]+&expires=\d+)/.exec(u || ''); if (m) curTok = m[1]; }
	function refreshTok() {
		if (Date.now() - lastRef < 10000) return; lastRef = Date.now();
		fetch('https://live.tvcrate.com/gettoken.php?key=' + encodeURIComponent(STREAM_KEY) + (NATIVE ? '&n=1' : ''))
			.then(r => r.ok ? r.json() : null).then(d => { if (d && d.url) setTok(d.url); }).catch(() => {});
	}
	let hideTimer = null;
	let shareOpen = false;
	let hls = null;
	let failCount = 0;
	let hasPlayed = false;
	let unavailable = false;
	let retryTimer = null;
	let lastMediaRec = 0;
	// СЃРІСЏР·РєР° РјРµР¶РґСѓ СЃС‚РѕСЂРѕР¶РµРј РїРѕС‚РѕРєР° Рё Р±Р°РЅРЅРµСЂРЅРѕР№ СЂРµРєР»Р°РјРѕР№: РµСЃР»Рё РїРѕС‚РѕРє Р·Р°РІРёСЃ, СЂРµРєР»Р°РјР° РјРіРЅРѕРІРµРЅРЅРѕ СѓР±РёСЂР°РµС‚СЃСЏ
	const TV_MODE = /[?&]tv=1/.test(location.search);   // РўР’: РјР°Р»Рѕ РїР°РјСЏС‚Рё вЂ” Р±СѓС„РµСЂ РїРѕРјРµРЅСЊС€Рµ
	function safePlay() { const p = video.play(); return (p && p.then) ? p : Promise.resolve(); }

	spinner.classList.add('visible');

	function showUI() {
		wrap.classList.add('ui-visible');
		wrap.classList.remove('hide-cursor');
		clearTimeout(hideTimer);
		if (!video.paused) {
			hideTimer = setTimeout(hideUI, 3000);
		}
	}

	function hideUI() {
		if (shareOpen) return;
		clearTimeout(hideTimer);
		wrap.classList.remove('ui-visible');
		if (!video.paused) wrap.classList.add('hide-cursor');
	}

	// РјРѕР±РёР»СЊРЅР°СЏ РІРµСЂСЃРёСЏ (РєР°Рє РІ YouTube): РµСЃР»Рё РєРЅРѕРїРѕРє РЅРµ РІРёРґРЅРѕ вЂ” РїРµСЂРІРѕРµ РєР°СЃР°РЅРёРµ С‚РѕР»СЊРєРѕ РїРѕРєР°Р·С‹РІР°РµС‚ РёС…, РїР°СѓР·Р°/play СЃСЂР°Р±Р°С‚С‹РІР°РµС‚ СЃРѕ СЃР»РµРґСѓСЋС‰РµРіРѕ
	let touchAt = 0, touchUiWasHidden = false;
	wrap.addEventListener('touchstart', () => {
		touchAt = Date.now();
		touchUiWasHidden = !wrap.classList.contains('ui-visible');   // Р·Р°РїРѕРјРёРЅР°РµРј РґРѕ showUI
	}, { passive: true });

	wrap.addEventListener('mousemove', showUI);
	wrap.addEventListener('touchstart', showUI, { passive: true });
	wrap.addEventListener('mouseleave', hideUI);
	video.addEventListener('play', showUI);

	function syncPlayState() {
		if (video.paused) {
			icoPl.style.display = '';
			icoPa.style.display = 'none';
			wrap.classList.add('paused');
			bigPlay.classList.add('visible');
		} else {
			icoPl.style.display = 'none';
			icoPa.style.display = '';
			wrap.classList.remove('paused');
			bigPlay.classList.remove('visible');
		}
	}

	function togglePlay() {
		if (video.paused) safePlay().catch(() => {});
		else video.pause();
	}

	btnPlay.addEventListener('click', togglePlay);
	bigPlay.addEventListener('click', togglePlay);

	// РєР»РёРє РІ Р»СЋР±РѕРµ РјРµСЃС‚Рѕ РїР»РµРµСЂР° = РїР°СѓР·Р°/play (РєР°Рє РІ YouTube); РЅРµ С‚СЂРѕРіР°РµРј С‚РѕР»СЊРєРѕ РЅР°СЃС‚РѕСЏС‰РёРµ СЌР»РµРјРµРЅС‚С‹ СѓРїСЂР°РІР»РµРЅРёСЏ
	const UI_SKIP = 'button, a, input, #vol-slider-wrap, #error, #share';

	wrap.addEventListener('click', e => {
		if (e.target.closest(UI_SKIP) || e.target === bigPlay) return;
		if (touchUiWasHidden && Date.now() - touchAt < 800) { touchUiWasHidden = false; return; }   // С‚Р°С‡ РїСЂРё СЃРєСЂС‹С‚С‹С… РєРЅРѕРїРєР°С…: РѕРЅРё СѓР¶Рµ РїРѕРєР°Р·Р°РЅС‹, РїР°СѓР·Сѓ РЅРµ С‚СЂРѕРіР°РµРј
		togglePlay();
	});

	wrap.addEventListener('dblclick', e => {
		if (e.target.closest(UI_SKIP)) return;
		toggleFS();
	});

	video.addEventListener('play',  syncPlayState);
	video.addEventListener('pause', syncPlayState);

	volSlider.addEventListener('input', () => {
		video.volume = parseFloat(volSlider.value);
		video.muted = video.volume === 0;
		syncMute();
	});

	btnMute.addEventListener('click', () => {
		video.muted = !video.muted;
		if (!video.muted && video.volume === 0) { video.volume = 0.7; volSlider.value = 0.7; }
		syncMute();
	});

	function syncMute() {
		const m = video.muted || video.volume === 0;
		icoVol.style.display = m ? 'none' : '';
		icoMut.style.display = m ? '' : 'none';
		wrap.classList.toggle('is-muted', m);
		if (!m) volSlider.value = video.volume;
		else volSlider.value = 0;
		volSlider.style.setProperty('--v', volSlider.value);
	}

	// Р·РІСѓРє РјРµРЅСЏРµС‚СЃСЏ Рё РёР· РєРѕРґР° (СЂРµРєР»Р°РјР° СЃС‚Р°СЂС‚СѓРµС‚ Р±РµР· Р·РІСѓРєР°, РїРѕС‚РѕРј Р·РІСѓРє РІРѕР·РІСЂР°С‰Р°РµС‚СЃСЏ) вЂ” СЃРѕСЃС‚РѕСЏРЅРёРµ РєРЅРѕРїРєРё СЃР»РµРґРёС‚ Р·Р° СЃР°РјРёРј РІРёРґРµРѕ
	video.addEventListener('volumechange', syncMute);

	// СЃРµРЅСЃРѕСЂРЅРѕРµ СѓСЃС‚СЂРѕР№СЃС‚РІРѕ: Р·РІСѓРє РІСЃРµРіРґР° 100%, РґР°Р»СЊС€Рµ С‡РµР»РѕРІРµРє СЂРµРіСѓР»РёСЂСѓРµС‚ РєРЅРѕРїРєР°РјРё С‚РµР»РµС„РѕРЅР°
	if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
		wrap.classList.add('touch');
		video.muted = false;
		video.volume = 1;
	}
	syncMute();

	video.addEventListener('waiting', () => { if (!unavailable && !isPlayingNow()) spinner.classList.add('visible'); });
	video.addEventListener('playing', () => {
		spinner.classList.remove('visible');
		hasPlayed = true; failCount = 0; unavailable = false;
		clearTimeout(retryTimer);
		errEl.style.display = 'none';
		reconn.style.display = 'none';
	});
	video.addEventListener('canplay', () => spinner.classList.remove('visible'));
	// СЃРїРёРЅРЅРµСЂ РїСЂРёРІСЏР·Р°РЅ Рє СЂРµР°Р»СЊРЅРѕРјСѓ РґРІРёР¶РµРЅРёСЋ РєР°РґСЂРѕРІ: РёРґС‘С‚ РІСЂРµРјСЏ вЂ” СЃРїРёРЅРЅРµСЂР° РЅРµС‚, С‡С‚Рѕ Р±С‹ РЅРё РїРёСЃР°Р»Р° СЃРµС‚СЊ
	let spinLastT = -1, spinAdvAt = 0;
	function isPlayingNow() { return !video.paused && !video.ended && video.readyState >= 3 && Date.now() - spinAdvAt < 1500; }
	video.addEventListener('timeupdate', () => {
		const t = video.currentTime;
		if (spinLastT >= 0 && t > spinLastT && !video.paused && !video.seeking && video.readyState >= 3) {
			spinAdvAt = Date.now();
			spinner.classList.remove('visible');
		}
		spinLastT = t;
	});
	setInterval(() => { if (isPlayingNow() && spinner.classList.contains('visible')) spinner.classList.remove('visible'); }, 500);
	video.addEventListener('pause', () => spinner.classList.remove('visible'));   // РїР°СѓР·Р° вЂ” РіСЂСѓР·РёС‚СЊ РЅРµС‡РµРіРѕ, СЃРїРёРЅРЅРµСЂ РЅРµ РЅСѓР¶РµРЅ

	btnFS.addEventListener('click', toggleFS);

	function lockLandscape() {
		try {
			if (!(window.matchMedia && matchMedia('(pointer: coarse)').matches)) return;
			const o = screen.orientation;
			if (o && o.lock) { const r = o.lock('landscape'); if (r && r.catch) r.catch(() => {}); }
		} catch(e) {}
	}

	function toggleFS() {
		if (!document.fullscreenElement) {
			const rf = wrap.requestFullscreen || wrap.webkitRequestFullscreen;
			if (rf) { const r = rf.call(wrap); if (r && r.then) r.then(lockLandscape, () => {}); else lockLandscape(); }
			else if (video.webkitEnterFullscreen) { try { video.webkitEnterFullscreen(); } catch(e) {} }
		} else {
			(document.exitFullscreen || document.webkitExitFullscreen).call(document);
		}
	}

	document.addEventListener('fullscreenchange', () => {
		const fs = !!document.fullscreenElement;
		if (!fs) { try { screen.orientation.unlock(); } catch(e) {} }
		icoFS.style.display  = fs ? 'none' : '';
		icoEFS.style.display = fs ? '' : 'none';
	});

	btnPip.addEventListener('click', () => {
		try {
			const r = document.pictureInPictureElement ? document.exitPictureInPicture() : video.requestPictureInPicture();
			if (r && r.catch) r.catch(() => {});
		} catch(e) {}
	});

	if (!document.pictureInPictureEnabled) btnPip.style.display = 'none';

	document.addEventListener('keydown', e => {
		if (e.target.tagName === 'INPUT') return;
		switch(e.code) {
			case 'Space': case 'KeyK': e.preventDefault(); togglePlay(); break;
			case 'KeyF': toggleFS(); break;
			case 'Escape': if (shareOpen) closeShare(); break;
			case 'KeyM': video.muted = !video.muted; syncMute(); break;
			case 'ArrowUp':   video.volume = Math.min(1, video.volume + 0.1); volSlider.value = video.volume; syncMute(); break;
			case 'ArrowDown': video.volume = Math.max(0, video.volume - 0.1); volSlider.value = video.volume; syncMute(); break;
		}
		showUI();
	});


	(function(){
		const box = document.getElementById('share');
		const note = document.getElementById('share-note');
		const bCopy = document.getElementById('sh-copy');
		const aWa = document.getElementById('sh-wa');
		const aTg = document.getElementById('sh-tg');
		const icoLink = document.getElementById('sh-ico-link');
		const icoOk = document.getElementById('sh-ico-ok');
		const lbCopy = bCopy.querySelector('.sh-lb');
		let noteTimer = null, copyTimer = null;

		if (!STREAM_KEY) { btnShare.style.display = 'none'; box.style.display = 'none'; return; }

		function shareUrl() { return SHARE_LINK || location.origin + location.pathname.replace(/index\.php$/, '') + '?key=' + encodeURIComponent(STREAM_KEY); }

		function say(t) {
			note.textContent = t; note.classList.add('on');
			clearTimeout(noteTimer); noteTimer = setTimeout(() => note.classList.remove('on'), 2200);
		}

		function copyText(t) {
			if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
			return new Promise((ok, fail) => {
				const a = document.createElement('textarea');
				a.value = t; a.setAttribute('readonly', '');
				a.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
				document.body.appendChild(a); a.select();
				let r = false; try { r = document.execCommand('copy'); } catch (e) {}
				a.remove(); r ? ok() : fail();
			});
		}

		function openShare() {
			const u = shareUrl();
			aWa.href = 'https://wa.me/?text=' + encodeURIComponent(SHARE_TITLE + '\n' + u);
			aTg.href = 'https://t.me/share/url?url=' + encodeURIComponent(u) + '&text=' + encodeURIComponent(SHARE_TITLE);
			note.classList.remove('on');
			shareOpen = true;
			box.classList.add('open'); box.setAttribute('aria-hidden', 'false');
			showUI();
		}

		window.closeShare = function () {
			shareOpen = false;
			box.classList.remove('open'); box.setAttribute('aria-hidden', 'true');
			if (!video.paused) { clearTimeout(hideTimer); hideTimer = setTimeout(hideUI, 3000); }
		};

		btnShare.addEventListener('click', () => { shareOpen ? window.closeShare() : openShare(); });
		box.addEventListener('click', e => { if (e.target === box) window.closeShare(); });
		aWa.addEventListener('click', () => setTimeout(window.closeShare, 200));
		aTg.addEventListener('click', () => setTimeout(window.closeShare, 200));

		bCopy.addEventListener('click', () => {
			copyText(shareUrl()).then(() => {
				icoLink.style.display = 'none'; icoOk.style.display = '';
				lbCopy.textContent = 'РЎРєРѕРїРёСЂРѕРІР°РЅРѕ';
				say('РЎСЃС‹Р»РєР° СЃРєРѕРїРёСЂРѕРІР°РЅР°');
				clearTimeout(copyTimer);
				copyTimer = setTimeout(() => { icoLink.style.display = ''; icoOk.style.display = 'none'; lbCopy.textContent = 'РЎРєРѕРїРёСЂРѕРІР°С‚СЊ'; }, 2200);
			}).catch(() => say('РќРµ СѓРґР°Р»РѕСЃСЊ СЃРєРѕРїРёСЂРѕРІР°С‚СЊ'));
		});
	})();

	function failLimit() { return hasPlayed ? 8 : 3; }

	function showReconnecting() {
		unavailable = false;
		errEl.style.display = 'none';
		console.log('[PLAYER] ' + (hasPlayed ? 'РїРµСЂРµРїРѕРґРєР»СЋС‡РµРЅРёРµ' : 'РїРѕРґРєР»СЋС‡РµРЅРёРµ') + ', РїРѕРїС‹С‚РєР° ' + failCount);
		if (!isPlayingNow()) spinner.classList.add('visible');
	}

	function showUnavailable() {
		if (STREAM_LINK) {
			document.getElementById('err-title').textContent = 'РўСЂР°РЅСЃР»СЏС†РёСЏ РІСЂРµРјРµРЅРЅРѕ РїСЂРёРѕСЃС‚Р°РЅРѕРІР»РµРЅР°';
			document.getElementById('err-text').innerHTML = 'РРґС‘С‚ РїРѕРґРіРѕС‚РѕРІРєР° Рє РЅР°С‡Р°Р»Сѓ С‚СЂР°РЅСЃР»СЏС†РёРё.<br>РџРѕРїСЂРѕР±СѓР№С‚Рµ С‡РµСЂРµР· 5вЂ“10 РјРёРЅСѓС‚.';
		}
		unavailable = true;
		spinner.classList.remove('visible');
		reconn.style.display = 'none';
		errEl.style.display = 'block';
	}

	function onFail(retryFn) {
		failCount++;
		clearTimeout(retryTimer);
		if (failCount >= failLimit()) {
			showUnavailable();
			retryTimer = setTimeout(retryFn, 12000);
		} else {
			showReconnecting();
			retryTimer = setTimeout(retryFn, 3000);
		}
	}

	retryBtn.addEventListener('click', () => {
		clearTimeout(retryTimer);
		failCount = Math.max(0, failLimit() - 1);
		showReconnecting();
		initPlayer();
	});

	function initPlayer() {
		if (!unavailable) spinner.classList.add('visible');
		// РІСЃС‘ СЂРµС€Р°РµС‚ gettoken.php: РЅР°С€ РїРѕС‚РѕРє (СЃРѕ СЃСЃС‹Р»РєРѕР№ СЃ С‚РѕРєРµРЅРѕРј), РІРЅРµС€РЅРёР№, smotret, tivix; РїРѕРІС‚РѕСЂС‹ РёРґСѓС‚ РјРёРјРѕ РєСЌС€Р° (fresh=1)
		const fresh = retried; retried = true;
		fetch('https://live.tvcrate.com/gettoken.php?key=' + encodeURIComponent(STREAM_KEY) + (NATIVE ? '&n=1' : '') + (fresh ? '&fresh=1' : ''))
			.then(r => { if (!r.ok) throw new Error('token'); return r.json(); })
			.then(d => { if (!d.url) throw new Error('token'); SRC = d.url; setTok(d.url); startPlayer(); clearInterval(tokTimer); if (curTok && !NATIVE) tokTimer = setInterval(refreshTok, 21600000); })
			.catch(() => onFail(initPlayer));
	}

	// РЅР°С€ РїРѕС‚РѕРє вЂ” РІСЃРµРіРґР° РїСЂСЏРјРѕР№ СЌС„РёСЂ. РљРѕРіРґР° ffmpeg РЅР° СЃРµСЂРІРµСЂРµ РѕСЃС‚Р°РЅР°РІР»РёРІР°РµС‚СЃСЏ, РѕРЅ РїРёС€РµС‚ РІ РїР»РµР№Р»РёСЃС‚ В«РєРѕРЅРµС†В» (#EXT-X-ENDLIST),
	// Рё РїР»РµРµСЂ СЃС‡РёС‚Р°РµС‚ СЌС„РёСЂ Р·Р°РєРѕРЅС‡РµРЅРЅС‹Рј: РґРѕРёРіСЂС‹РІР°РµС‚ СЃС‚Р°СЂС‹Рµ СЃРµРіРјРµРЅС‚С‹ Рё РІСЃС‚Р°С‘С‚. РџРѕСЌС‚РѕРјСѓ РїСЂРё В«РєРѕРЅС†РµВ» РїРѕРґРєР»СЋС‡Р°РµРјСЃСЏ Р·Р°РЅРѕРІРѕ.
	let endedAt = 0;
	function ownLive() { return /\/\/[a-z0-9-]+\.tvcrate\.com\/stream_\d+\//i.test(SRC); }
	function liveEnded() {
		if (!ownLive() || Date.now() - endedAt < 2000) return;
		endedAt = Date.now();
		console.warn('[PLAYER] СЃРµСЂРІРµСЂ РѕС‚РґР°Р» РєРѕРЅРµС† СЌС„РёСЂР° (ffmpeg РїРµСЂРµР·Р°РїСѓСЃРєР°РµС‚СЃСЏ), РїРµСЂРµРїРѕРґРєР»СЋС‡Р°СЋ');
		if (hls) { hls.destroy(); hls = null; }
		else { video.onerror = video.onstalled = video.onloadedmetadata = null; video.removeAttribute('src'); video.load(); }
		spinner.classList.add('visible');
		onFail(initPlayer);
	}
	video.addEventListener('ended', liveEnded);

	function startPlayer() {
		if (!unavailable) spinner.classList.add('visible');

		if (window.Hls && Hls.isSupported()) {
			if (hls) hls.destroy();

			hls = new Hls({
			  lowLatencyMode: false,
				  xhrSetup: (xhr, url) => { if (curTok && /^https?:\/\/[a-z0-9-]+\.tvcrate\.com\//i.test(url)) { const u = url.replace(/[?&]token=[^&]*&expires=\d+$/, ''); xhr.open('GET', u + (u.indexOf('?') < 0 ? '?' : '&') + curTok, true); } },

			  manifestLoadingMaxRetry: 3,
			  manifestLoadingRetryDelay: 1000,
			  levelLoadingMaxRetry: 3,
			  fragLoadingMaxRetry: 10,

			  maxBufferLength: TV_MODE ? 20 : 60,
			  maxMaxBufferLength: TV_MODE ? 30 : 120,
			  maxBufferSize: TV_MODE ? 20000000 : 60000000,
			  backBufferLength: TV_MODE ? 10 : 30,

			  liveSyncDurationCount: 10,
			  liveMaxLatencyDurationCount: 20,

			  liveDurationInfinity: false
			});

			hls.loadSource(SRC);
			hls.attachMedia(video);

			hls.on(Hls.Events.MANIFEST_PARSED, (e, data) => {
				const isLive = (hls.levels && hls.levels[0] && hls.levels[0].details && hls.levels[0].details.live) !== false;
				liveBadge.style.display = isLive ? 'inline-flex' : 'none';

				safePlay().then(() => {
					spinner.classList.remove('visible');
					syncPlayState();
				}).catch(() => {
					spinner.classList.remove('visible');
					syncPlayState();
				});
			});

			hls.on(Hls.Events.LEVEL_LOADED, (e, data) => {
				if (data.details && data.details.live === false) liveEnded();
			});

			hls.on(Hls.Events.ERROR, (e, data) => {
				console.warn('[HLS]', data.type, data.details, data.fatal);
					if (data.response && (data.response.code === 410 || data.response.code === 403)) refreshTok();

				if (!data.fatal) return;

				if (data.details === 'manifestLoadError' || data.details === 'levelLoadError') {
					onFail(initPlayer);
					return;
				}
				if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
					onFail(() => { if (hls) hls.startLoad(); });
				} else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
					// РѕРґРЅР° РїРѕРїС‹С‚РєР° РјСЏРіРєРѕРіРѕ РІРѕСЃСЃС‚Р°РЅРѕРІР»РµРЅРёСЏ; РµСЃР»Рё РѕС€РёР±РєР° РїРѕРІС‚РѕСЂРёР»Р°СЃСЊ РјРµРЅСЊС€Рµ С‡РµРј С‡РµСЂРµР· 5 СЃ вЂ” РїРѕР»РЅРѕРµ РїРµСЂРµРїРѕРґРєР»СЋС‡РµРЅРёРµ
					const now = Date.now();
					if (now - lastMediaRec < 5000) { lastMediaRec = 0; onFail(initPlayer); }
					else { lastMediaRec = now; hls.recoverMediaError(); }
				} else {
					onFail(initPlayer);
				}
			});

		} else if (video.canPlayType('application/vnd.apple.mpegurl')) {
			video.src = SRC;

			video.onloadedmetadata = () => {
				if (ownLive() && isFinite(video.duration)) { liveEnded(); return; }   // iPhone: Сѓ СЌС„РёСЂР° РґР»РёС‚РµР»СЊРЅРѕСЃС‚СЊ Р±РµСЃРєРѕРЅРµС‡РЅР°
				safePlay().then(() => {
					spinner.classList.remove('visible');
					syncPlayState();
				}).catch(() => {
					spinner.classList.remove('visible');
					syncPlayState();
				});
			};

			video.onerror = () => onFail(initPlayer);

			video.onstalled = () => {
				setTimeout(() => {
					video.src = SRC;
					safePlay().catch(() => {});
				}, 3000);
			};
		}
	}



	(function(){
		if (!STREAM_KEY) return;
		const sid = ((window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^a-z0-9]/gi, '').slice(0, 32);
		const site = CFG.site, sig = CFG.sig;
		let anc = '';
		if (!site) { try { const ao = window.location.ancestorOrigins; if (ao && ao.length) anc = new URL(ao[0]).hostname.toLowerCase().replace(/^www\./, '').replace(/[^a-z0-9.-]/g, '').slice(0, 80); } catch (e) {} }
		const BEAT_URL = CFG.beatUrl;
		function beat() {
			const mode = curTok ? 'o' : 'd';   // РЅРµС‚ С‚РѕРєРµРЅР° = РїРѕС‚РѕРє РЅРµ С‡РµСЂРµР· РЅР°С€ СЃРµСЂРІРµСЂ
			if (video.paused || video.ended || unavailable || !hasPlayed) return;
			const tid = (/token=([A-Za-z0-9_-]{22})/.exec(curTok) || [])[1] || '';
			new Image().src = BEAT_URL + '?k=' + encodeURIComponent(STREAM_KEY) + '&m=' + mode + '&s=' + sid + '&h=' + encodeURIComponent(site) + '&g=' + sig + (anc ? '&a=' + encodeURIComponent(anc) : '') + '&t=' + tid + '&_=' + Date.now();
		}
		video.addEventListener('playing', beat);
		setInterval(beat, 15000);
	})();

	// ---- СЃС‚РѕСЂРѕР¶ РїРѕС‚РѕРєР°: РµСЃР»Рё РєР°СЂС‚РёРЅРєР° Р·Р°СЃС‚С‹Р»Р° (РєСЂСѓС‚РёС‚СЃСЏ СЃРїРёРЅРЅРµСЂ, Р° РєР°РґСЂС‹ РЅРµ РёРґСѓС‚), РїР»РµРµСЂ СЃР°Рј РѕР¶РёРІР°РµС‚ ----
	// 8 СЃ Р±РµР· РґРІРёР¶РµРЅРёСЏ: СѓР±РёСЂР°РµРј СЂРµРєР»Р°РјСѓ, РїРѕРґС‚Р°Р»РєРёРІР°РµРј Р·Р°РіСЂСѓР·РєСѓ Рё РїСЂС‹РіР°РµРј РЅР° В«Р¶РёРІРѕР№В» РєСЂР°Р№;
	// 16 СЃ (30 СЃ, РµСЃР»Рё РїРѕС‚РѕРє РµС‰С‘ РЅРё СЂР°Р·Сѓ РЅРµ РёРіСЂР°Р»): РїРѕР»РЅРѕРµ РїРµСЂРµРїРѕРґРєР»СЋС‡РµРЅРёРµ СЃ РЅРѕРІС‹Рј С‚РѕРєРµРЅРѕРј.
	(function(){
		let lastT = -1, stuck = 0;
		setInterval(() => {
			if (unavailable || video.paused || video.ended) { stuck = 0; lastT = -1; return; }
			const t = video.currentTime;
			if (t !== lastT) { lastT = t; stuck = 0; return; }
			stuck++;
			if (stuck === 8) {
				console.warn('[PLAYER] РєР°РґСЂ РЅРµ РёРґС‘С‚ 8 СЃ, РїСЂРѕР±СѓСЋ РїРѕРґС‚РѕР»РєРЅСѓС‚СЊ');
				try {
					if (hls) {
						hls.startLoad();
						if (hls.liveSyncPosition) video.currentTime = hls.liveSyncPosition;
					}
				} catch (e) {}
				safePlay().catch(() => {});
			}
			if (stuck >= (hasPlayed ? 16 : 30)) {
				stuck = 0; lastT = -1;
				console.warn('[PLAYER] Р·Р°РІРёСЃ, РїРµСЂРµРїРѕРґРєР»СЋС‡Р°СЋ');
				onFail(initPlayer);
			}
		}, 1000);
	})();

	initPlayer();
})();
