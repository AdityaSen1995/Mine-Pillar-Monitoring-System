(() => {
  const tabs = {
    movement: document.getElementById('movement-tab'),
    failure: document.getElementById('failure-tab')
  };
  const modules = {
    movement: document.getElementById('movement-module'),
    failure: document.getElementById('failure-module')
  };

  function showModule(name) {
    for (const key of Object.keys(tabs)) {
      const active = key === name;
      tabs[key].classList.toggle('is-active', active);
      tabs[key].setAttribute('aria-selected', String(active));
      modules[key].hidden = !active;
    }
    // Leaflet needs a resize notification after its map container is revealed.
    window.dispatchEvent(new Event('resize'));
  }

  tabs.movement.addEventListener('click', () => showModule('movement'));
  tabs.failure.addEventListener('click', () => showModule('failure'));
})();
