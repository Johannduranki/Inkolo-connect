import test from 'node:test';
import assert from 'node:assert/strict';
import { communityDisplayName, communityDisplayRow, zionUnityName } from '../../frontend/public/community-display-names.js';
import { communityHierarchy } from '../../frontend/public/community-hierarchy.js';
import { communityDisplayState } from '../src/community-display-state.js';
import { publicRegistrationCommunities, registerCommunityMember } from '../src/community-registration.js';
import { brandingDirectory } from '../src/branding.js';
import { tenantDirectory, permissionsFor } from '../src/tenant-access.js';
import { coreCommunityMapping } from '../src/core-user-import.js';

const freeze = value => {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
};
const fixture = () => ({
  users: [{ id: 'test-member', status: 'active', roles: ['Member'] }],
  importedCommunities: [{ id: 'community-zuc', tenantId: 'tenant-zuc', tenantName: 'ZUC', name: 'ZUC Community', status: 'ACTIVE' }],
  churches: [{ id: 'community-zuc', tenantId: 'tenant-zuc', name: 'ZUC Community' }],
  memberCommunities: [{ memberId: 'test-member', tenantId: 'tenant-zuc', tenantName: 'ZUC', churchId: 'community-zuc', communityId: 'community-zuc', churchName: 'ZUC Community', communityName: 'ZUC Community', isPrimary: true }],
  tenantAccessDirectory: [{ id: 'tenant-zuc', name: 'ZUC' }],
  brandingDirectory: [{ kind: 'community', id: 'community-zuc', tenantId: 'tenant-zuc', name: 'ZUC Community' }],
  cycleServiceAvailability: { tenants: [{ id: 'tenant-zuc', name: 'ZUC', serviceCodes: ['wallet'] }], communities: [{ id: 'community-zuc', tenantId: 'tenant-zuc', name: 'ZUC Community', serviceCodes: ['wallet'] }] },
  wallets: [{ userId: 'test-member', balanceCents: 1234 }],
  serviceSubscriptions: [{ userId: 'test-member', communityId: 'community-zuc', tenantId: 'tenant-zuc', communityName: 'ZUC Community', status: 'active' }],
  securityAudit: [{ action: 'test', name: 'ZUC' }],
  tenantStaff: []
});

test('old labels have the exact requested display name without a suffix', () => {
  for (const name of ['ZUC', 'ZUC Community', ' zuc community ', 'Zion Unity Connect Community', 'Zion Unity Connect']) {
    assert.equal(communityDisplayName('community-zuc', name), zionUnityName);
    assert.equal(communityDisplayName('tenant-zuc', name), zionUnityName);
  }
  assert.equal(communityDisplayName('unrelated', 'ZUC Community'), 'ZUC Community');
  assert.equal(communityDisplayName('community-zuc', 'A later approved name'), 'A later approved name');
});

test('read projection changes only display fields, leaving identities and all stored history intact', () => {
  const state = freeze(fixture()), original = JSON.stringify(state), view = communityDisplayState(state);
  assert.equal(view.importedCommunities[0].name, zionUnityName);
  assert.equal(view.churches[0].name, zionUnityName);
  assert.equal(view.memberCommunities[0].churchName, zionUnityName);
  assert.equal(view.memberCommunities[0].communityName, zionUnityName);
  assert.equal(view.memberCommunities[0].tenantName, zionUnityName);
  assert.equal(view.tenantAccessDirectory[0].name, zionUnityName);
  assert.equal(view.brandingDirectory[0].name, zionUnityName);
  assert.equal(view.cycleServiceAvailability.tenants[0].name, zionUnityName);
  assert.equal(view.cycleServiceAvailability.communities[0].name, zionUnityName);
  assert.deepEqual(view.memberCommunities[0], { ...state.memberCommunities[0], tenantName: zionUnityName, churchName: zionUnityName, communityName: zionUnityName });
  for (const key of ['users', 'wallets', 'serviceSubscriptions', 'securityAudit', 'tenantStaff']) assert.equal(view[key], state[key]);
  assert.equal(JSON.stringify(state), original);
  assert.throws(() => { view.memberCommunities[0].memberId = 'different'; }, TypeError);
});

test('immutable snapshots are cached but new revisions never reuse stale directory data', () => {
  const state = freeze(fixture()), view = communityDisplayState(state);
  assert.equal(communityDisplayState(state), view);
  const next = structuredClone(state); next.importedCommunities[0].status = 'INACTIVE'; freeze(next);
  assert.notEqual(communityDisplayState(next), view);
  assert.equal(communityDisplayState(next).importedCommunities[0].status, 'INACTIVE');
  assert.equal(publicRegistrationCommunities(communityDisplayState(next)).length, 0);
  const unrelated = freeze({ users: [] }); assert.equal(communityDisplayState(unrelated), unrelated);
});

test('public registration, branding and tenant directories agree even inside raw-state mutations', () => {
  const state = fixture(), before = structuredClone(state);
  assert.deepEqual(publicRegistrationCommunities(state), [{ id: 'community-zuc', name: zionUnityName, tenantName: zionUnityName }]);
  assert(brandingDirectory(state).every(row => row.name === zionUnityName));
  assert.equal(tenantDirectory(state)[0].name, zionUnityName);
  assert.deepEqual(permissionsFor(state, state.users[0], 'tenant-zuc'), []);
  const existing = registerCommunityMember(state, 'test-member', 'community-zuc');
  assert.equal(existing.alreadyMember, true);
  assert.equal(existing.membership.communityName, zionUnityName);
  assert.deepEqual(state, before);
  state.users.push({ id: 'new-test-member', status: 'active', roles: ['Member'] });
  const joined = registerCommunityMember(state, 'new-test-member', 'community-zuc');
  assert.equal(joined.membership.communityName, zionUnityName);
  assert.equal(joined.membership.churchId, 'community-zuc');
  assert.equal(joined.membership.tenantId, 'tenant-zuc');
  assert.deepEqual(state.memberCommunities[0], before.memberCommunities[0]);
});

test('browser-stored admin defaults and marketing text are renamed without touching URLs or codes', () => {
  const tenant = freeze({ id: 'tenant-zuc', name: 'ZUC', companyName: 'ZUC', registrationNumber: 'ZUC-TEST', website: 'https://zuc.example', branding: { logoUrl: '/zuc-logo.png' }, websiteConfig: { websiteTitle: 'ZUC', mainHeading: 'ZUC powered by Duranki', shortDescription: 'ZUC is connected.', aboutText: 'ZUC can manage services.', callToActionText: 'Join ZUC', domainName: 'zuc.example', socialLinks: '@zuc' } });
  const hierarchy = communityHierarchy([tenant], [{ id: 'community-zuc', tenantId: 'tenant-zuc', name: 'ZUC Community' }]);
  const renamed = hierarchy.tenants[0];
  assert.equal(renamed.name, zionUnityName); assert.equal(renamed.companyName, zionUnityName);
  assert.equal(hierarchy.communities[0].name, zionUnityName);
  assert.equal(renamed.websiteConfig.mainHeading, 'Zion Unity Connect powered by Duranki');
  assert.equal(renamed.websiteConfig.callToActionText, 'Join Zion Unity Connect');
  assert.equal(renamed.websiteConfig.domainName, tenant.websiteConfig.domainName);
  assert.equal(renamed.websiteConfig.socialLinks, tenant.websiteConfig.socialLinks);
  for (const key of ['id', 'registrationNumber', 'website', 'branding']) assert.equal(renamed[key], tenant[key]);
  assert.equal(communityDisplayRow(renamed), renamed);
  assert.equal(tenant.name, 'ZUC');
});

test('siblings keep their names and source imports keep their original identifiers', () => {
  const sibling = { id: 'community-other', tenantId: 'tenant-zuc', name: 'Another congregation', tenantName: 'ZUC' };
  assert.deepEqual(communityDisplayRow(sibling), { ...sibling, tenantName: zionUnityName });
  assert.deepEqual(coreCommunityMapping[1], { id: 'community-zuc', tenantId: 'tenant-zuc', tenantName: zionUnityName, name: zionUnityName, type: 'Church' });
});

test('FaithBridge displays as MK Chaplains Connect without moving tenant or changing branding and history', () => {
  const id = 'community-faithbridge-connect', tenantId = 'tenant-ingwe-test', name = 'MK Chaplains Connect';
  const community = { id, tenantId, tenantName: 'Ingwe Connect', name: 'FaithBridge Connect', status: 'ACTIVE' };
  const membership = { memberId: 'synthetic-member', tenantId, communityId: id, churchId: id, communityName: community.name, churchName: community.name };
  const state = freeze({
    users: [{ id: 'synthetic-member', status: 'active', roles: ['Member'] }],
    importedCommunities: [community], churches: [{ ...community }], memberCommunities: [membership],
    tenantAccessDirectory: [{ id: tenantId, name: 'Ingwe Connect' }],
    brandingDirectory: [{ ...community, kind: 'community' }],
    entityBranding: { ['community:' + id]: { logoUrl: '/api/branding/images/synthetic-logo', revision: 1 } },
    cycleServiceAvailability: { tenants: [{ id: tenantId, serviceCodes: ['wallet'] }], communities: [{ ...community, serviceCodes: ['wallet'] }] },
    serviceSubscriptions: [{ userId: 'synthetic-member', tenantId, communityId: id, status: 'active', amountCents: 100 }],
    wallets: [{ userId: 'synthetic-member', balanceCents: 500 }], securityAudit: [{ action: 'test', communityName: community.name }]
  });
  const before = JSON.stringify(state), view = communityDisplayState(state);
  for (const key of ['importedCommunities', 'churches', 'brandingDirectory']) assert.equal(view[key][0].name, name);
  assert.deepEqual(view.memberCommunities[0], { ...membership, communityName: name, churchName: name });
  assert.equal(view.cycleServiceAvailability.communities[0].name, name);
  for (const key of ['users', 'entityBranding', 'wallets', 'serviceSubscriptions', 'securityAudit', 'tenantAccessDirectory']) assert.equal(view[key], state[key]);
  assert.deepEqual(publicRegistrationCommunities(state), [{ id, name, tenantName: 'Ingwe Connect' }]);
  assert.deepEqual(communityHierarchy([], [community]).communities[0], { ...community, name });
  assert.equal(JSON.stringify(state), before);
  assert.equal(communityDisplayName('unrelated', 'FaithBridge Connect'), 'FaithBridge Connect');
  assert.equal(communityDisplayName(id, 'MK Chaplains Connect'), name);
  assert.equal(communityDisplayName(id, ' faithbridge connect '), name);
});
