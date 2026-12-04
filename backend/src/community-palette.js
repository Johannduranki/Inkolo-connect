// Keep public presentation tied to the canonical community, not its name or parent tenant.
const defaults = new Map([
  ['community-ilembe-traders', ['#0b3d2e', '#197347', '#facc15', '#effaf3']],
  ['community-core-inkolo', ['#062d6b', '#145fb3', '#58c91a', '#f2f8ff']],
  ['community-ecosa', ['#321347', '#51266b', '#dfbd72', '#f6f2e9']],
  ['community-faithbridge-connect', ['#443021', '#85501f', '#dba649', '#fbf7ef']],
  ['community-zuc', ['#124c5b', '#167781', '#65c8be', '#eff8f7']]
]);
const fields = ['primaryColor', 'secondaryColor', 'accentColor', 'backgroundColor'];
const valid = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

const communityLogos = new Map([
  ['community-core-inkolo', '/inkolo-connect-logo.png'],
  ['community-ilembe-traders', '/trader-connect-logo.png'],
  ['community-zuc', '/zuc-logo.png'],
  ['community-ecosa', '/communities/ecosa/church-logo.webp']
]);

export function entityLogoUrl(state, kind, id, community) {
  if (!id) return '';
  const saved = state.entityBranding?.[kind + ':' + id]?.logoUrl;
  if (saved) return saved;
  if (kind === 'tenant' && id === 'tenant-inkolo') return '/inkolo-connect-logo.png';
  if (kind === 'tenant' && id === 'tenant-zuc') return '/zuc-logo.png';
  if (kind !== 'community') return '';
  const ids = new Set([id,...(community?.aliases || [])]);
  const church = state.churches?.find(row => (!row.tenantId || row.tenantId === community?.tenantId) && ids.has(row.id) && row.branding?.logoUrl);
  return church?.branding.logoUrl || communityLogos.get(id) || '';
}

function generated(id) {
  let hash = 2166136261;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0),16777619);
  const hue = (hash >>> 0) % 360;
  const hex = (h,s,l) => '#' + [0,8,4].map(n => {
    const k = (n+h/30)%12, a = s*Math.min(l,1-l);
    return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');
  }).join('');
  return [hex(hue,.56,.22),hex(hue,.54,.35),hex((hue+42)%360,.65,.57),hex(hue,.38,.96)];
}

export function communityPalette(state, community) {
  if (!community?.id) return null;
  const ids = new Set([community.id,...(community.aliases || [])]);
  const match = r => (!r.tenantId || r.tenantId === community.tenantId) && (ids.has(r.id) || ids.has(r.platformCommunityId));
  const sources = [
    state.churches?.find(match)?.branding,
    state.entityBranding?.['community:'+community.id],
    state.importedCommunities?.find(match)?.branding,
    community.branding
  ];
  const base = defaults.get(community.id) || generated(community.id);
  return Object.fromEntries(fields.map((key,i)=>[key,sources.map(row=>row?.[key]).find(valid) || base[i]]));
}
