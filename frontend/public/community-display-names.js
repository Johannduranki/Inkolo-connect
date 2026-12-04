export const zionUnityName = 'Zion Unity Connect';
const zionIds = ['tenant-zuc', 'community-zuc'];
const legacyName = /^(?:ZUC|Zion Unity Connect)(?: Community)?$/i;

export function communityDisplayName(id, name) {
  if (id === 'community-ecosa' && typeof name === 'string' && /^ecosa(?: connect)?$/i.test(name.trim())) return 'ECOSA Connect';
  if (id === 'community-faithbridge-connect' && typeof name === 'string' && /^FaithBridge Connect(?: Community)?$/i.test(name.trim())) return 'MK Chaplains Connect';
  return zionIds.includes(id) && typeof name === 'string' && legacyName.test(name.trim()) ? zionUnityName : name;
}

// Only presentation fields are mapped. IDs, domains, contacts and historical records stay intact.
export function communityDisplayRow(row) {
  let result = row;
  const set = (key, value) => {
    if (value === row[key]) return;
    if (result === row) result = { ...row };
    result[key] = value;
  };
  set('name', communityDisplayName(row.platformCommunityId || row.id, row.name));
  set('tenantName', communityDisplayName(row.tenantId, row.tenantName));
  set('communityName', communityDisplayName(row.platformCommunityId || row.communityId || row.churchId, row.communityName));
  set('churchName', communityDisplayName(row.churchId || row.communityId || row.platformCommunityId, row.churchName));
  if (row.id === 'tenant-zuc') {
    set('companyName', communityDisplayName(row.id, row.companyName));
    if (row.websiteConfig) {
      let website = row.websiteConfig;
      for (const key of ['websiteTitle', 'mainHeading', 'shortDescription', 'aboutText', 'callToActionText']) {
        const text = website[key];
        if (typeof text !== 'string') continue;
        const renamed = text.replace(/\b(?:ZUC(?: Community)?|Zion Unity Connect Community)\b/gi, zionUnityName);
        if (renamed === text) continue;
        if (website === row.websiteConfig) website = { ...website };
        website[key] = renamed;
      }
      set('websiteConfig', website);
    }
  }
  return result;
}
