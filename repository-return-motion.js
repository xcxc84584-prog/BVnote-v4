/* Repository return motion V1: one animation for the complete list. */
(() => {
  const init = () => {
    const home = document.getElementById('home');
    const list = document.getElementById('repoList');
    if (!home || !list) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let previouslyVisible = false;
    let awaitingRows = false;
    let frame = 0;

    const homeVisible = () => !home.hidden &&
      getComputedStyle(home).display !== 'none' &&
      getComputedStyle(home).visibility !== 'hidden';
    const rowsAvailable = () => list.childElementCount > 0 && !list.hidden;

    const reset = () => {
      list.classList.remove('repo-return-slide');
      // Cancel an in-flight animation when navigation leaves the home screen.
      list.getAnimations().forEach(animation => {
        if (animation.animationName === 'repo-return-slide-v1') animation.cancel();
      });
    };

    const play = () => {
      awaitingRows = false;
      if (reducedMotion.matches || !rowsAvailable()) return;
      reset();
      // Restart on every distinct entry, even after a previous animation completed.
      void list.offsetWidth;
      list.classList.add('repo-return-slide');
    };

    const sync = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const nowVisible = homeVisible();
        if (!nowVisible) {
          previouslyVisible = false;
          awaitingRows = false;
          reset();
          return;
        }
        if (!previouslyVisible) {
          previouslyVisible = true;
          if (rowsAvailable()) play();
          else awaitingRows = true;
        } else if (awaitingRows && rowsAvailable()) {
          play();
        }
      });
    };

    const onHomeMutation = () => {
      // Record an exit immediately, even if exit and re-entry share a frame.
      if (!homeVisible()) {
        previouslyVisible = false;
        awaitingRows = false;
        reset();
      }
      sync();
    };

    new MutationObserver(onHomeMutation).observe(home, {
      attributes: true, attributeFilter: ['hidden', 'style', 'class']
    });
    new MutationObserver(sync).observe(document.body, {
      attributes: true, attributeFilter: ['data-page']
    });
    new MutationObserver(sync).observe(list, {
      childList: true, attributes: true, attributeFilter: ['hidden']
    });
    list.addEventListener('animationend', event => {
      if (event.target === list && event.animationName === 'repo-return-slide-v1')
        list.classList.remove('repo-return-slide');
    });
    reducedMotion.addEventListener?.('change', () => {
      if (reducedMotion.matches) reset();
    });
    sync();
  };

  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
