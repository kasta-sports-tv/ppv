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
	// (?noad=1 РІ Р°РґСЂРµСЃРµ РїР»РµРµСЂР° РїРѕР»РЅРѕСЃС‚СЊСЋ РІС‹РєР»СЋС‡Р°РµС‚ Р±Р°РЅРЅРµСЂС‹ вЂ” СѓРґРѕР±РЅРѕ РґР»СЏ РїСЂРѕРІРµСЂРєРё)
	const AD_OFF_FLAG = /[?&]noad=1/.test(location.search);
	const TV_MODE = /[?&]tv=1/.test(location.search);   // РўР’: РјР°Р»Рѕ РїР°РјСЏС‚Рё вЂ” Р±СѓС„РµСЂ РїРѕРјРµРЅСЊС€Рµ
	const adHook = { hide: function(){}, recent: function(){ return false; }, strike: function(){} };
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

	// ---- Р±Р°РЅРЅРµСЂРЅР°СЏ СЂРµРєР»Р°РјР° РІРЅРёР·Сѓ РїР»РµРµСЂР°: РІРєР»СЋС‡Р°РµС‚СЃСЏ РіР°Р»РѕС‡РєРѕР№ РІ Р°РґРјРёРЅРєРµ (РІРєР»Р°РґРєР° В«Р РµРєР»Р°РјР°В»). Р’С‹РєР»СЋС‡РµРЅР° вЂ” Р±Р»РѕРє РЅРёС‡РµРіРѕ РЅРµ РґРµР»Р°РµС‚ ----
	// Р“Р»Р°РІРЅРѕРµ РїСЂР°РІРёР»Рѕ: СЂРµРєР»Р°РјР° РЅРёРєРѕРіРґР° РЅРµ РґРѕР»Р¶РЅР° РјРµС€Р°С‚СЊ РїРѕС‚РѕРєСѓ.
	//  вЂў РѕРїСЂРѕСЃ РЅР°СЃС‚СЂРѕРµРє РЅР°С‡РёРЅР°РµС‚СЃСЏ С‚РѕР»СЊРєРѕ РєРѕРіРґР° РїРѕС‚РѕРє СѓР¶Рµ РїРѕС€С‘Р», РёРґС‘С‚ СЂРµРґРєРѕ, СЃ С‚Р°Р№РјР°СѓС‚РѕРј Рё СЃ СѓРІРµР»РёС‡РµРЅРёРµРј РїР°СѓР·С‹ РїСЂРё РѕС€РёР±РєР°С…;
	//  вЂў Р±Р°РЅРЅРµСЂ РїРѕРєР°Р·С‹РІР°РµС‚СЃСЏ С‚РѕР»СЊРєРѕ РїСЂРё Р·Р°РїР°СЃРµ Р±СѓС„РµСЂР°, Рё С‚СѓС‚ Р¶Рµ СѓР±РёСЂР°РµС‚СЃСЏ, РµСЃР»Рё Р±СѓС„РµСЂ РїСЂРѕСЃРµР» РёР»Рё РїРѕС‚РѕРє Р·Р°РІРёСЃ;
	//  вЂў РµСЃР»Рё РёР·-Р·Р° Р±Р°РЅРЅРµСЂР° РїРѕС‚РѕРє РїСЂРѕСЃРµР» РґРІР°Р¶РґС‹, Р±Р°РЅРЅРµСЂС‹ РѕС‚РєР»СЋС‡Р°СЋС‚СЃСЏ Сѓ СЌС‚РѕРіРѕ Р·СЂРёС‚РµР»СЏ РґРѕ РїРµСЂРµР·Р°РіСЂСѓР·РєРё СЃС‚СЂР°РЅРёС†С‹;
	//  вЂў Р»СЋР±Р°СЏ РѕС€РёР±РєР° РІ СЂРµРєР»Р°РјРЅРѕРј РєРѕРґРµ РіР»СѓС€РёС‚СЃСЏ Рё РґРѕ РїР»РµРµСЂР° РЅРµ РґРѕС…РѕРґРёС‚.
	(function(){
		if (AD_OFF_FLAG) return;
		const bar = document.getElementById('adbar'), box = document.getElementById('adbox');
		const fr = document.getElementById('adfr'), btnX = document.getElementById('adx');
		if (!bar || !box || !fr || !btnX) return;
		const API = CFG.adqUrl;
		// РєСЂРµСЃС‚РёРє РІСЃРµРіРґР° РµСЃС‚СЊ; СЂСЏРґРѕРј СЃ РЅРёРј С‚РёС…РёР№ РѕР±СЂР°С‚РЅС‹Р№ РѕС‚СЃС‡С‘С‚ В«Р РµРєР»Р°РјР° В· 24В»
		const cdEl = document.createElement('span'), xEl = document.createElement('span');
		cdEl.style.cssText = 'font-size:11px;line-height:1;font-weight:400;opacity:.75;margin-right:7px;white-space:nowrap;letter-spacing:.2px';
		xEl.textContent = 'вњ•';
		btnX.textContent = ''; btnX.appendChild(cdEl); btnX.appendChild(xEl);
		btnX.style.cssText += ';display:flex;align-items:center;justify-content:center;width:auto;padding:0 10px;border-radius:999px';
		function cdUpd() { try { cdEl.textContent = 'Р РµРєР»Р°РјР° В· ' + Math.max(0, Math.ceil((hideAt - Date.now()) / 1000)); } catch (e) {} }
		let cfg = null, base = null, pending = null, cur = null, hideAt = 0, rot = -1, shown = false, playSec = 0;
		let lastShow = 0, strikes = 0, dead = false, loadFails = 0, loadTimer = null, lowCnt = 0;
		const WAIT = 12000;   // СЃРєРѕР»СЊРєРѕ Р¶РґС‘Рј, РїРѕРєР° СЂРµРєР»Р°РјРЅР°СЏ СЃРµС‚СЊ РѕС‚СЂРёСЃСѓРµС‚ Р±Р°РЅРЅРµСЂ; РЅРµ РѕС‚СЂРёСЃРѕРІР°Р»Р° вЂ” Р±Р°РЅРЅРµСЂ С‚Р°Рє Рё РЅРµ РїРѕРєР°Р·С‹РІР°РµРј
		let adT0 = 0, frOk = false, ctxS = '', tried = [];   // id Р±Р°РЅРЅРµСЂРѕРІ, СѓР¶Рµ РѕРїСЂРѕР±РѕРІР°РЅРЅС‹С… РІ СЌС‚РѕРј РїРѕРєР°Р·Рµ 
		let ready = false, chk = null, amode = 'dom';   // ready: СЂРµРєР»Р°РјР° РѕС‚СЂРёСЃРѕРІР°РЅР° Рё Р±Р°РЅРЅРµСЂ РЅР° СЌРєСЂР°РЅРµ; amode: dom вЂ” СЃРјРѕС‚СЂРёРј РІРѕ С„СЂРµР№Рј, msg вЂ” РЇРЅРґРµРєСЃ СЃР°Рј СЃРѕРѕР±С‰Р°РµС‚

		// СЃРєРѕР»СЊРєРѕ СЃРµРєСѓРЅРґ РІРёРґРµРѕ СѓР¶Рµ РІ Р±СѓС„РµСЂРµ РІРїРµСЂРµРґРё С‚РµРєСѓС‰РµР№ РїРѕР·РёС†РёРё
		function ahead() {
			try {
				const b = video.buffered, t = video.currentTime;
				for (let i = 0; i < b.length; i++) if (t >= b.start(i) - 0.3 && t <= b.end(i)) return b.end(i) - t;
			} catch (e) {}
			return 0;
		}

		function schedule(ms) {
			clearTimeout(loadTimer);
			if (dead) return;
			loadTimer = setTimeout(load, ms || (loadFails ? Math.min(120000, 25000 * (loadFails + 1)) : 25000));
		}

		function apply(d) {
			if (!d) return;
			if (base === null) base = d.push || 0;   // В«РїРѕРєР°Р·Р°С‚СЊ СЃРµР№С‡Р°СЃВ», РЅР°Р¶Р°С‚РѕРµ РґРѕ РЅР°С€РµРіРѕ РїСЂРёС…РѕРґР°, РЅРµ РІ СЃС‡С‘С‚
			if (!d.on) { cfg = null; hide(); return; }
			cfg = d;
			if (d.push > base) {
				base = d.push;
				if (d.pa <= 90) pending = { id: d.pb || 0, until: Date.now() + (90 - d.pa) * 1000 };
			}
		}

		function load() {
			if (dead) return;
			// РїРѕРєР° РїРѕС‚РѕРє РЅРµ РїРѕС€С‘Р» (РёР»Рё Р·СЂРёС‚РµР»СЊ СѓС€С‘Р» РЅР° РґСЂСѓРіСѓСЋ РІРєР»Р°РґРєСѓ) Рє СЂРµРєР»Р°РјРЅРѕРјСѓ СЃРµСЂРІРµСЂСѓ РЅРµ С…РѕРґРёРј
			if (!hasPlayed || unavailable) { schedule(3000); return; }
			if (document.hidden) { schedule(25000); return; }
			const ac = window.AbortController ? new AbortController() : null;
			const to = setTimeout(() => { try { if (ac) ac.abort(); } catch (e) {} }, 6000);
			fetch(API + '?_=' + Date.now(), { cache: 'no-store', signal: ac ? ac.signal : undefined })
				.then(r => r.ok ? r.json() : Promise.reject())
				.then(d => { loadFails = 0; apply(d); })
				.catch(() => { loadFails++; })
				.then(() => { clearTimeout(to); schedule(); });
		}

		// Р±Р°РЅРЅРµСЂС‹ РґР»СЏ СЌС‚РѕРіРѕ Р·СЂРёС‚РµР»СЏ: СЃРµСЂРІРµСЂ СѓР¶Рµ СѓР±СЂР°Р» С‚Рµ, С‡С‚Рѕ Р·Р°РїСЂРµС‰РµРЅС‹ РІ РµРіРѕ СЃС‚СЂР°РЅРµ
		function list() { return cfg.b || []; }
		// РїРѕ РѕС‡РµСЂРµРґРё; РїРµСЂРІС‹Р№ Р±Р°РЅРЅРµСЂ Сѓ РєР°Р¶РґРѕРіРѕ Р·СЂРёС‚РµР»СЏ СЃР»СѓС‡Р°Р№РЅС‹Р№, С‡С‚РѕР±С‹ РїРѕРєР°Р·С‹ РґРµР»РёР»РёСЃСЊ РїРѕСЂРѕРІРЅСѓ
		function pick(id) {
			if (id && cfg.pf && cfg.pf.id === id) return cfg.pf;   // В«РЎРµР№С‡Р°СЃВ»: РїРѕРєР°Р·С‹РІР°РµРј СЌС‚РѕС‚ Р±Р°РЅРЅРµСЂ, РґР°Р¶Рµ РµСЃР»Рё РѕРЅ РІС‹РєР»СЋС‡РµРЅ РґР»СЏ РѕР±С‹С‡РЅРѕР№ РѕС‡РµСЂРµРґРё
			const L = list(); if (!L.length) return null;
			if (id) { const x = L.find(b => b.id === id); if (x) return x; }
			rot = rot < 0 ? Math.floor(Math.random() * L.length) : rot + 1;
			return L[rot % L.length];
		}
		// Р±Р°РЅРЅРµСЂ С€РёСЂРµ РїР»РµРµСЂР° СѓРјРµРЅСЊС€Р°РµС‚СЃСЏ, С‡С‚РѕР±С‹ РІР»РµР·С‚СЊ
		function fit() {
			if (!cur) return;
			const sc = Math.min(1, Math.max(0.2, (wrap.clientWidth - 16) / cur.w));
			box.style.width = Math.round(cur.w * sc) + 'px';
			box.style.height = Math.round(cur.h * sc) + 'px';
			const f = fr.firstChild; if (f) f.style.transform = 'scale(' + sc + ')';
		}
		// РѕС‚СЂРёСЃРѕРІР°Р»Р°СЃСЊ Р»Рё СЂРµРєР»Р°РјР° РІРѕ С„СЂРµР№РјРµ: true вЂ” РґР°, false вЂ” РїРѕРєР° РЅРµС‚, null вЂ” Р·Р°РіР»СЏРЅСѓС‚СЊ РІРѕ С„СЂРµР№Рј РЅРµР»СЊР·СЏ
		function drawn(f) {
			try {
				const d = f.contentDocument; if (!d || !d.body) return false;
				const skip = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, LINK: 1, META: 1 };
				const media = { IFRAME: 1, IMG: 1, CANVAS: 1, VIDEO: 1, OBJECT: 1, EMBED: 1, SVG: 1 };
				const els = d.body.querySelectorAll('*');
				for (let i = 0; i < els.length; i++) {
					const e = els[i]; if (skip[e.tagName]) continue;
					const r = e.getBoundingClientRect();
					if (r.width < 30 || r.height < 15) continue;
					if (media[e.tagName.toUpperCase()] || e.shadowRoot) return true;
					if ((e.innerText || '').trim() !== '') return true;
					const bg = f.contentWindow.getComputedStyle(e).backgroundImage;
					if (bg && bg !== 'none') return true;
				}
				return false;
			} catch (x) { return null; }
		}
		// СЂРµРєР»Р°РјР° РѕС‚СЂРёСЃРѕРІР°Р»Р°СЃСЊ: Р±Р°РЅРЅРµСЂ РІС‹РµР·Р¶Р°РµС‚
		// СЃС‡С‘С‚С‡РёРє РїРѕРєР°Р·РѕРІ РїРѕ РґРЅСЏРј: Р»С‘РіРєРёР№ В«РјР°СЏРєВ», РѕС‚РІРµС‚Р° РЅРµ Р¶РґС‘Рј, РѕС€РёР±РєРё РіР»СѓС€РёРј
		// РІ РјР°СЏРє РґРѕР±Р°РІР»СЏРµРј СЃР°Р№С‚ (РіРґРµ РІСЃС‚СЂРѕРµРЅ РїР»РµРµСЂ) Рё РєР»СЋС‡ РєР°РЅР°Р»Р°; СЃС‚СЂР°РЅСѓ, IP Рё СѓСЃС‚СЂРѕР№СЃС‚РІРѕ СЃРµСЂРІРµСЂ РѕРїСЂРµРґРµР»СЏРµС‚ СЃР°Рј
		let adSite = CFG.site || '';
		if (!adSite) { try { const ao = window.location.ancestorOrigins; if (ao && ao.length) adSite = new URL(ao[0]).hostname.toLowerCase().replace(/^www\./, '').replace(/[^a-z0-9.-]/g, '').slice(0, 80); } catch (e) {} }
		function stat(id, r, why, x, ms) { try { new Image().src = API + '?h=' + id + '&r=' + r + '&w=' + encodeURIComponent(why || '') + '&m=' + (ms !== undefined ? ms : adT0 ? Date.now() - adT0 : 0) + '&x=' + encodeURIComponent(x || '') + '&s=' + encodeURIComponent(adSite) + '&k=' + encodeURIComponent(STREAM_KEY || '') + '&_=' + Date.now(); } catch (e) {} }
		// ---- РїСЂРѕРІРµСЂРєР° Р±Р»РѕРєРёСЂРѕРІС‰РёРєР°: С‚РѕР»СЊРєРѕ РїСЂРё РЅРµСѓРґР°С‡Рµ, РѕРґРёРЅ СЂР°Р· Р·Р° РїСЂРѕСЃРјРѕС‚СЂ, РІ С„РѕРЅРµ, РЅРµ РґРѕР»СЊС€Рµ 3 СЃ ----
		let probeP = null;
		// true вЂ” РѕС‚РІРµС‚РёР», false вЂ” Р·Р°РїСЂРѕСЃ РѕС‚РєР»РѕРЅС‘РЅ, null вЂ” РЅРµ СѓСЃРїРµР»Рё СѓР·РЅР°С‚СЊ
		function reach(url) {
			return new Promise(res => {
				setTimeout(() => res(null), 3000);
				try { fetch(url, { method: 'HEAD', mode: 'no-cors', cache: 'no-store' }).then(() => res(true), () => res(false)); } catch (e) { res(null); }
			});
		}
		// Р±Р»РѕРє-РїСЂРёРјР°РЅРєР° СЃ В«СЂРµРєР»Р°РјРЅС‹РјРёВ» РєР»Р°СЃСЃР°РјРё: РµСЃР»Рё РµРіРѕ СЃРєСЂС‹Р»Рё, СЌС‚Рѕ Р±Р»РѕРєРёСЂРѕРІС‰РёРє
		function bait() {
			return new Promise(res => {
				try {
					const d = document.createElement('div');
					d.className = 'ad-banner adsbox ad-placement pub_300x250 text-ad';
					d.style.cssText = 'position:absolute;left:-9999px;top:0;width:10px;height:10px';
					document.body.appendChild(d);
					setTimeout(() => { try { const h = !d.offsetHeight || getComputedStyle(d).visibility === 'hidden'; d.remove(); res(h); } catch (e) { res(null); } }, 200);
				} catch (e) { res(null); }
			});
		}
		// СЃРІРѕСЏ РїСЂРёРјР°РЅРєР° ads.js СЂСЏРґРѕРј СЃ adq.php: true вЂ” РµС‘ Р·Р°Р±Р»РѕРєРёСЂРѕРІР°Р»Рё
		function ownBait() {
			return new Promise(res => {
				setTimeout(() => res(null), 3000);
				try {
					const u = new URL(API.replace(/[^\/]*(\?.*)?$/, 'ads.js'), location.href);
					if (u.origin !== location.origin) { res(null); return; }
					const s = document.createElement('script');
					s.onload = () => { s.remove(); res(false); };
					s.onerror = () => {
						s.remove();
						// 404 Рё РїСЂРѕС‡РёРµ РѕС‚РІРµС‚С‹ СЃРµСЂРІРµСЂР° вЂ” СЌС‚Рѕ РЅРµ Р±Р»РѕРєРёСЂРѕРІРєР° (РЅР°РїСЂРёРјРµСЂ, С„Р°Р№Р» РЅРµ Р·Р°Р»РёС‚)
						fetch(u.href, { method: 'HEAD', cache: 'no-store' }).then(r => res(r.ok ? true : null), () => res(true));
					};
					s.src = u.href;
					document.head.appendChild(s);
				} catch (e) { res(null); }
			});
		}
		function probe() {
			if (!probeP) probeP = Promise.all([bait(), ownBait(), reach('https://yandex.ru/ads/system/context.js'), reach('https://yandex.ru/favicon.ico')]);
			return probeP;
		}
		// СѓС‚РѕС‡РЅСЏРµРј РїСЂРёС‡РёРЅСѓ РЅРµСѓРґР°С‡Рё; РµСЃР»Рё РЅРёС‡РµРіРѕ РЅРµ РґРѕРєР°Р·Р°РЅРѕ, РѕСЃС‚Р°С‘С‚СЃСЏ РїСЂРµР¶РЅСЏСЏ
		function report(id, why, x) {
			const ms = adT0 ? Date.now() - adT0 : 0;
			const send = (w, sign) => stat(id, 'err', w, sign ? sign + ' was:' + why + ' ' + (x || '') : x, ms);
			if (['ctx_blocked', 'net_silent', 'empty', 'frame_load'].indexOf(why) < 0) { send(why); return; }
			probe().then(([b, own, yaAd, yaAny]) => {
				const ya = why === 'ctx_blocked' || why === 'net_silent';
				if (b === true) send('adblock', 'bait');
				else if (own === true) send('adblock', 'adsjs');
				else if (ya && yaAd === false && yaAny === true) send('adblock', 'yaads');
				else if (ya && yaAd === false && yaAny === false) send('ya_down', 'yandex');
				else send(why);
			}).catch(() => send(why));
		}
		// Р±Р°РЅРЅРµСЂ РІС‹РµС…Р°Р», РЅРѕ РІРёРґРµРЅ Р»Рё РѕРЅ: С„РёР»СЊС‚СЂ РјРѕРі СЃРєСЂС‹С‚СЊ СЃР°Рј Р±Р»РѕРє
		function unseen() {
			try {
				const f = fr.firstChild;
				if (!f || !wrap.offsetHeight) return false;
				return !f.offsetWidth || !f.offsetHeight || getComputedStyle(f).visibility === 'hidden';
			} catch (e) { return false; }
		}
		function reveal(mode) {
			ready = true;
			const b = cur, ms = adT0 ? Date.now() - adT0 : 0;
			if (b) setTimeout(() => {
				if (cur === b && unseen()) stat(b.id, 'err', 'ad_hidden', mode, ms);
				else stat(b.id, 'ok', mode || 'ok', '', ms);
			}, 1200);
			hideAt = Date.now() + (cfg ? cfg.show : 30) * 1000;
			cdUpd();
			bar.style.transition = 'none'; bar.classList.remove('pre'); void bar.offsetWidth; bar.style.transition = '';
			bar.classList.add('on');
		}
		// СЃРЅР°С‡Р°Р»Р° Р±Р°РЅРЅРµСЂ РіСЂСѓР·РёС‚СЃСЏ РЅРµРІРёРґРёРјС‹Рј; РїРѕРєР°Р·С‹РІР°РµРј, С‚РѕР»СЊРєРѕ РµСЃР»Рё СЂРµРєР»Р°РјР° РїСЂРёС€Р»Р°
		function prepare(b, retry) {
			if (!retry) tried = [];
			tried.push(b.id);
			adT0 = Date.now(); frOk = false; ctxS = ''; cur = b; ready = false; amode = 'dom'; shown = true; playSec = 0; lowCnt = 0; lastShow = Date.now();
			clearInterval(chk); fr.textContent = '';
			const f = document.createElement('iframe');
			// sandbox СѓР±СЂР°РЅ: РѕРЅ РјРµС€Р°Р» СЂРµРєР»Р°РјРЅС‹Рј СЃРµС‚СЏРј РѕС‚СЂРёСЃРѕРІС‹РІР°С‚СЊ Р±Р°РЅРЅРµСЂС‹
			f.src = API + '?f=' + b.id + '&_=' + Date.now();   // РєРѕРґ Р±Р°РЅРЅРµСЂР° РіСЂСѓР·РёС‚СЃСЏ С‚РѕР»СЊРєРѕ РєРѕРіРґР° РїРѕСЂР° РїРѕРєР°Р·С‹РІР°С‚СЊ, РІРѕ С„СЂРµР№РјРµ
			f.setAttribute('scrolling', 'no'); f.setAttribute('frameborder', '0'); f.setAttribute('title', 'Р РµРєР»Р°РјР°'); f.addEventListener('load', () => { if (cur === b) frOk = true; });
			f.style.cssText = 'display:block;border:0;background:transparent;transform-origin:0 0;width:' + b.w + 'px;height:' + b.h + 'px';
			fr.appendChild(f);
			fit();
			bar.classList.add('pre');
			const t0 = Date.now(); let blind = 0;
			chk = setInterval(() => {
				try {
					if (cur !== b || ready) { clearInterval(chk); return; }
					if (amode === 'msg') {   // РЇРЅРґРµРєСЃ СЃР°Рј СЃРѕРѕР±С‰Р°РµС‚ РѕР± РѕС‚СЂРёСЃРѕРІРєРµ (onRender); Р¶РґС‘Рј С‚РѕР»СЊРєРѕ РµРіРѕ СЃРѕРѕР±С‰РµРЅРёСЏ
						if (Date.now() - t0 > WAIT) { clearInterval(chk); fail(b, ctxS == 'ctx_missing' ? 'ctx_blocked' : 'net_silent', (frOk ? '' : 'noload ') + (ctxS || 'nodiag')); }
						return;
					}
					const r = drawn(f);
					if (r === true) { clearInterval(chk); reveal('ok_dom'); }
					else if (r === null) {   // С„СЂРµР№Рј СЃ РґСЂСѓРіРѕРіРѕ РґРѕРјРµРЅР°: РїСЂРѕРІРµСЂРёС‚СЊ РЅРµР»СЊР·СЏ, РїРѕРєР°Р·С‹РІР°РµРј С‡РµСЂРµР· 4 СЃРµРєСѓРЅРґС‹
						if (!blind) blind = Date.now();
						if (Date.now() - blind > 4000) { clearInterval(chk); reveal('ok_blind'); }
					}
					else if (Date.now() - t0 > WAIT) { clearInterval(chk); fail(b, frOk ? 'empty' : 'frame_load'); }   // СЂРµРєР»Р°РјР° РЅРµ РїСЂРёС€Р»Р°: РїСЂРѕР±СѓРµРј СЃР»РµРґСѓСЋС‰РёР№ Р±Р°РЅРЅРµСЂ
				} catch (x) {}
			}, 400);
		}
		// Р±Р°РЅРЅРµСЂ РЅРµ РѕС‚СЂРёСЃРѕРІР°Р»СЃСЏ: СѓР±РёСЂР°РµРј РµРіРѕ (РєРѕРґ РІС‹РіСЂСѓР¶Р°РµС‚СЃСЏ), С‡РµСЂРµР· РїР°СѓР·Сѓ РїСЂРѕР±СѓРµРј СЃР»РµРґСѓСЋС‰РёР№; РІСЃРµ РїРѕ РѕС‡РµСЂРµРґРё, РїРѕРєР° РЅРµ РїРѕРєР°Р¶РµС‚СЃСЏ РёР»Рё РЅРµ РєРѕРЅС‡Р°С‚СЃСЏ
		// СЃР»РµРґСѓСЋС‰РёР№ РїСЂРѕР±СѓРµРј С‚РѕР»СЊРєРѕ РµСЃР»Рё РїРѕС‚РѕРє Р·РґРѕСЂРѕРІ (РёРіСЂР°РµС‚, Р±СѓС„РµСЂ >= 4 СЃ); РёРЅР°С‡Рµ РїРµСЂРµР±РѕСЂ РѕСЃС‚Р°РЅР°РІР»РёРІР°РµС‚СЃСЏ РґРѕ РѕР±С‹С‡РЅРѕРіРѕ РёРЅС‚РµСЂРІР°Р»Р°
		function fail(b, why, x) {
			if (cur !== b || ready) return;
			report(b.id, why || 'unknown', x);
			hide();
			setTimeout(() => {
				try {
					if (dead || cur || !cfg || !ok() || ahead() < 4) return;
					const n = list().filter(x => tried.indexOf(x.id) < 0)[0];
					if (n) prepare(n, true);
				} catch (e) {}
			}, 4000);
		}
		function hide() {
			if (!cur) return;
			clearInterval(chk); cur = null; ready = false;
			bar.classList.remove('pre', 'on');
			setTimeout(() => { if (!cur) fr.textContent = ''; }, 500);   // РїРѕСЃР»Рµ С‚РѕРіРѕ РєР°Рє Р±Р°РЅРЅРµСЂ СѓРµС…Р°Р»: РѕСЃС‚Р°РЅР°РІР»РёРІР°РµРј РµРіРѕ РєРѕРґ
		}
		// Р±Р°РЅРЅРµСЂ РјРµС€Р°Р» РїРѕС‚РѕРєСѓ: СѓР±РёСЂР°РµРј, Р° РЅР° РІС‚РѕСЂРѕР№ СЂР°Р· РѕС‚РєР»СЋС‡Р°РµРј Р±Р°РЅРЅРµСЂС‹ Сѓ СЌС‚РѕРіРѕ Р·СЂРёС‚РµР»СЏ
		function strike() {
			strikes++;
			hide();
			if (strikes >= 2) { dead = true; clearTimeout(loadTimer); cfg = null; pending = null; }
		}
		function ok() { return !video.paused && !video.ended && hasPlayed && !unavailable && !document.hidden; }

		adHook.hide = hide;
		adHook.strike = strike;
		adHook.recent = function () { return !!cur || (Date.now() - lastShow < 25000); };

		// СЃС‚СЂР°С…РѕРІРєР°: РїРѕРєР° Р±Р°РЅРЅРµСЂ РЅР° СЌРєСЂР°РЅРµ, РїРѕС‚РѕРє РЅРµ РґРѕР»Р¶РµРЅ РІСЃС‚Р°РІР°С‚СЊ РЅР° РїР°СѓР·Сѓ СЃР°Рј (Р·РІСѓРє/РІРёРґРµРѕ РІ СЂРµРєР»Р°РјРµ, РўР’ СЃ РѕРґРЅРёРј РґРµРєРѕРґРµСЂРѕРј Рё С‚.Рї.)
		// РїР°СѓР·Р° РЅРµ РѕС‚ Р·СЂРёС‚РµР»СЏ (РЅРµ Р±С‹Р»Рѕ РЅР°Р¶Р°С‚РёСЏ РїСѓР»СЊС‚Р°/РєР»РёРєР°/РєР»Р°РІРёС€Рё) в†’ СЃСЂР°Р·Сѓ play; РµСЃР»Рё РїРѕРІС‚РѕСЂРёР»Р°СЃСЊ РІ С‚РµС‡РµРЅРёРµ 4 СЃ вЂ” Р±Р°РЅРЅРµСЂ СѓР±РёСЂР°РµРј
		let userAt = 0, resumeAt = 0;
		['keydown', 'mousedown', 'touchstart', 'click'].forEach(t => document.addEventListener(t, () => { userAt = Date.now(); }, true));
		video.addEventListener('pause', () => {
			try {
				if (dead || !cur || video.ended || unavailable || document.hidden) return;
				if (Date.now() - userAt < 1500) return;
				console.warn('[PLAYER] РїР°СѓР·Р° РїСЂРё СЂРµРєР»Р°РјРµ РЅРµ РѕС‚ Р·СЂРёС‚РµР»СЏ, Р±Р°РЅРЅРµСЂ #' + cur.id);
				if (Date.now() - resumeAt < 4000) strike();
				resumeAt = Date.now();
				safePlay().catch(() => {});
			} catch (e) {}
		});

		// СЂР°Р· РІ СЃРµРєСѓРЅРґСѓ: СЃС‡РёС‚Р°РµРј РІСЂРµРјСЏ, РїРѕРєР° РІРёРґРµРѕ СЂРµР°Р»СЊРЅРѕ РёРіСЂР°РµС‚
		setInterval(() => {
			try {
				if (dead) { hide(); return; }
				if (cur) {
					if (unavailable || !cfg || document.hidden || (ready && Date.now() >= hideAt)) { hide(); return; }
					if (ready) cdUpd();
					// РїРѕРєР° Р±Р°РЅРЅРµСЂ РЅР° СЌРєСЂР°РЅРµ, СЃР»РµРґРёРј Р·Р° Р±СѓС„РµСЂРѕРј: РїСЂРѕСЃРµР» вЂ” СѓР±РёСЂР°РµРј Р±Р°РЅРЅРµСЂ СЃСЂР°Р·Сѓ
					if (ahead() < 1.5) { if (++lowCnt >= 3) { lowCnt = 0; strike(); } } else lowCnt = 0;
					return;
				}
				if (!cfg || !ok()) return;
				if (pending) {   // РєРѕРјР°РЅРґР° В«РїРѕРєР°Р·Р°С‚СЊ СЃРµР№С‡Р°СЃВ» РёР· Р°РґРјРёРЅРєРё
					const p = pending;
					if (ahead() < 4) return;
					pending = null;
					if (Date.now() < p.until) { const b = pick(p.id); if (b) prepare(b); }
					return;
				}
				if (++playSec >= (shown ? cfg.every * 60 : cfg.first)) {
					if (ahead() < 4) return;   // РїРѕС‚РѕРє Р±РµР· Р·Р°РїР°СЃР° Р±СѓС„РµСЂР°: Р¶РґС‘Рј, РїРѕРєР° РѕРЅ РЅР°Р±РµСЂС‘С‚СЃСЏ
					const b = pick(0);
					if (b) prepare(b); else playSec = 0;
				}
			} catch (e) {}
		}, 1000);

		// СЃРѕРѕР±С‰РµРЅРёСЏ РѕС‚ СЂРµРєР»Р°РјРЅРѕРіРѕ С„СЂРµР№РјР° (РєРѕРґ РЇРЅРґРµРєСЃР°): init вЂ” Р±СѓРґРµС‚ СЃРѕРѕР±С‰РµРЅРёРµ РѕР± РѕС‚СЂРёСЃРѕРІРєРµ, ok вЂ” СЂРµРєР»Р°РјР° РѕС‚СЂРёСЃРѕРІР°РЅР°, err вЂ” РЅРµ РїСЂРёС€Р»Р°
		window.addEventListener('message', e => {
			try {
				const d = e.data; if (!cur || !d || !d.adq) return;
				const f = fr.firstChild; if (!f || e.source !== f.contentWindow) return;
				if (d.adq === 'init') amode = 'msg';
				else if (d.adq === 'diag') ctxS = d.ctx ? 'ctx_ok' : 'ctx_missing';
				else if (d.adq === 'ok') { if (!ready) { clearInterval(chk); reveal('ok_msg'); } }
				else if (d.adq === 'err' && !ready && d.t !== 'warning') fail(cur, 'net_err', String(d.t || '') + (d.m ? ':' + d.m : ''));
				else if (d.adq === 'nocode' && !ready) fail(cur, 'no_code', String(d.t || ''));
			} catch (x) {}
		});

		// РєР»РёРєРё РїРѕ Р±Р°РЅРЅРµСЂСѓ РЅРµ РґРѕР»Р¶РЅС‹ СЃС‚Р°РІРёС‚СЊ РІРёРґРµРѕ РЅР° РїР°СѓР·Сѓ
		['click', 'dblclick'].forEach(t => bar.addEventListener(t, e => e.stopPropagation()));
		btnX.addEventListener('click', hide);
		window.addEventListener('resize', fit);
		document.addEventListener('fullscreenchange', () => setTimeout(fit, 150));

		schedule(1500);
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
				try { if (adHook.recent()) adHook.strike(); else adHook.hide(); } catch (e) {}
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
