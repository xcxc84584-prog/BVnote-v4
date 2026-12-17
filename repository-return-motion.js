/* Repository return motion V1: animate the complete list as one surface. */
(() => {
  const init = () => {
    const home = document.getElementById('home');
    const list = document.getElementById('repoList');
    if (!home || !list) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let wasVisible = false;
    let pending = 0;
    const visible = () => !home.hidden && getComputedStyle(home).display !== 'none' && !list.hidden;
    const play = () => {
      if (reduced.matches || !list.children.length) return;
      list.classList.remove('repo-return-slide');
      void list.offsetWidth;
      list.classList.add('repo-return-slide');
    };
    const sync = () => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        const now = visible();
        if (now && !wasVisible) play();
        wasVisible = now;
      });
    };
    home.addEventListener('animationend', e => {
      if (e.target === list) list.classList.remove('repo-return-slide');
    });
    new MutationObserver(sync).observe(home, {attributes:true,attributeFilter:['hidden','style','class']});
    new MutationObserver(sync).observe(document.body, {attributes:true,attributeFilter:['data-page']});
    // A return may render the list after the home section becomes visible.
    new MutationObserver(() => {
      if (visible() && !wasVisible) sync();
    }).observe(list, {childList:true});
    sync();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
})();
