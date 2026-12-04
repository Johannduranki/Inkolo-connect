const fields = {primary:'primaryColor',secondary:'secondaryColor',accent:'accentColor',background:'backgroundColor'};
export function applyCommunityPalette(root, palette) {
  const active = Object.values(fields).every(key=>typeof palette?.[key]==='string' && /^#[a-f0-9]{6}$/i.test(palette[key]));
  if (active && !root.ownerDocument.querySelector('link[data-community-styles]')) {
    const link=root.ownerDocument.createElement('link');
    link.rel='stylesheet'; link.href='/community-theme.css'; link.dataset.communityStyles='true';
    root.ownerDocument.head.append(link);
  }
  for (const [name,key] of Object.entries(fields)) {
    const property='--community-'+name;
    if (!active) root.style.removeProperty(property);
    else if (root.style.getPropertyValue(property)!==palette[key]) root.style.setProperty(property,palette[key]);
  }
  root.classList.toggle('community-themed',active);
}
