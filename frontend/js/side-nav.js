/**
 * Left rail. Items are <button data-section="map|buildings|offices|facilities|events|help">.
 * Wide screens: always expanded. Narrow screens: icons only, the menu button expands it.
 */
export function createSideNav({ rail, menuButton, onSelect }) {
  const items = [...rail.querySelectorAll('[data-section]')];
  const menuLabel = menuButton.querySelector('.sr-only');

  function setExpanded(expanded) {
    rail.dataset.expanded = String(expanded);
    menuButton.setAttribute('aria-expanded', String(expanded));
    menuLabel.textContent = expanded ? 'Collapse menu' : 'Expand menu';
  }

  function setActive(section) {
    for (const item of items) {
      if (item.dataset.section === section) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    }
  }

  menuButton.addEventListener('click', () => setExpanded(rail.dataset.expanded !== 'true'));

  for (const item of items) {
    item.addEventListener('click', () => {
      setExpanded(false);
      onSelect(item.dataset.section);
    });
  }

  // Tapping the map or a panel while the narrow rail is open closes it again.
  document.addEventListener('pointerdown', (event) => {
    if (rail.dataset.expanded === 'true' && !rail.contains(event.target)) setExpanded(false);
  });

  return { setActive, collapse: () => setExpanded(false) };
}
