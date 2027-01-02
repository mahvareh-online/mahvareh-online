// Google Cast Web Sender. DLNA remains the preferred native Android path.
// This file loads after app.js and never blocks local playback on the SDK.
(() => {
  if (castSupported() || !window.isSecureContext || !castBtn) return;
  let context = null;
  let busy = false;
  let loadedUrl = null;
  let generation = 0;

  function session() { return context && context.getCurrentSession(); }
  function refresh() {
    castBtn.hidden = !context || !currentChannel || !!channelEmbedUrl(currentChannel);
    castBtn.classList.toggle('active', !!session());
    castBtn.setAttribute('aria-pressed', String(!!session()));
    if (castStopBtn) {
      castStopBtn.hidden = !session();
      castStopBtn.textContent = S('castStop');
    }
  }

  // Existing UI refreshes on channel/language changes. Preserve its native path.
  const nativeUpdate = updateCastBtn;
  updateCastBtn = function () { nativeUpdate(); refresh(); };

  function renderSession() {
    if (!castPanel || !session()) return;
    castPanel.hidden = false;
    if (castTitleEl) castTitleEl.textContent = S('castLabel');
    if (castNoteEl) castNoteEl.textContent = S('castNote');
    if (castListEl) {
      castListEl.textContent = S('castPlaying') + session().getCastDevice().friendlyName;
    }
    refresh();
  }

  // Run before the existing DLNA handler, which remains untouched for Android.
  castBtn.addEventListener('click', async () => {
    if (!context || busy || !currentChannel || channelEmbedUrl(currentChannel)) return;
    busy = true;
    try {
      // Calling requestSession directly from the click preserves user activation.
      if (!session()) await context.requestSession();
      const target = session();
      const channel = currentChannel;
      if (!target || !channel || channelEmbedUrl(channel)) return;
      // Send the original network URL, never an MSE blob or browser-only proxy.
      const source = !proxyMode && currentStreamUrl && /\.m3u8(?:[?#]|$)/i.test(currentStreamUrl)
        ? currentStreamUrl : channel.url;
      const url = new URL(source, location.href);
      if (!/^https?:$/.test(url.protocol)) throw new Error('Unsupported stream URL');
      if (loadedUrl === url.href) { renderSession(); return; }
      const media = new chrome.cast.media.MediaInfo(url.href,
        /\.mp4(?:[?#]|$)/i.test(url.href) ? 'video/mp4' : 'application/x-mpegURL');
      media.streamType = chrome.cast.media.StreamType.LIVE;
      media.metadata = new chrome.cast.media.GenericMediaMetadata();
      media.metadata.title = channel.name || '';
      const request = new chrome.cast.media.LoadRequest(media);
      request.autoplay = true;
      const attempt = ++generation;
      await target.loadMedia(request);
      if (attempt !== generation || target !== session()) return;
      loadedUrl = url.href;
      // Pause only after a successful handoff of the channel still on screen.
      if (currentChannel === channel) {
        video.pause();
        setStatus(S('castPlaying') + target.getCastDevice().friendlyName);
      }
      renderSession();
    } catch (error) {
      const code = error && (error.code || error);
      if (code !== chrome.cast.ErrorCode.CANCEL) {
        const noDevices = context.getCastState() === cast.framework.CastState.NO_DEVICES_AVAILABLE;
        setStatus(S(noDevices ? 'castNone' : 'castFail'), true);
      }
    } finally { busy = false; refresh(); }
  });

  if (castStopBtn) castStopBtn.addEventListener('click', () => {
    const target = session();
    if (!target) return;
    ++generation;
    loadedUrl = null;
    target.endSession(true);
    if (castPanel) castPanel.hidden = true;
  });

  window.__onGCastApiAvailable = (available) => {
    if (!available || context) return;
    context = cast.framework.CastContext.getInstance();
    context.setOptions({
      receiverApplicationId: chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
      autoJoinPolicy: chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
    });
    context.addEventListener(cast.framework.CastContextEventType.CAST_STATE_CHANGED, refresh);
    context.addEventListener(cast.framework.CastContextEventType.SESSION_STATE_CHANGED, (event) => {
      if (event.sessionState === cast.framework.SessionState.SESSION_ENDED) {
        ++generation;
        loadedUrl = null;
        if (castPanel) castPanel.hidden = true;
      }
      refresh();
    });
    refresh();
  };
  const sdk = document.createElement('script');
  sdk.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
  sdk.async = true;
  document.head.appendChild(sdk);
})();
