const tabs = [...document.querySelectorAll('[role="tab"][data-scene]')];
const gallery = document.querySelector('#scene-gallery');
function activate(tab) {
  for (const item of tabs) {
    const active = item === tab;
    item.setAttribute('aria-selected', String(active));
    item.tabIndex = active ? 0 : -1;
  }
  gallery.dataset.mode = tab.dataset.scene;
  gallery.setAttribute('aria-labelledby', tab.id);
  for (const card of gallery.querySelectorAll('[data-kind]')) {
    card.hidden = tab.dataset.scene !== 'both' && card.dataset.kind !== tab.dataset.scene;
  }
}
for (const tab of tabs) {
  tab.addEventListener('click', () => activate(tab));
  tab.addEventListener('keydown', event => {
    const index = tabs.indexOf(tab);
    let next;
    if (event.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length];
    else if (event.key === 'ArrowLeft') next = tabs[(index + tabs.length - 1) % tabs.length];
    else if (event.key === 'Home') next = tabs[0];
    else if (event.key === 'End') next = tabs[tabs.length - 1];
    if (next) { event.preventDefault(); activate(next); next.focus(); }
  });
}
