import { communityDisplayRow } from '../../frontend/public/community-display-names.js';

const views = new WeakMap();
function displayRows(rows) {
  if (!Array.isArray(rows)) return rows;
  const mapped = rows.map(row => {
    const view = communityDisplayRow(row);
    if (view === row) return row;
    if (view.websiteConfig !== row.websiteConfig) Object.freeze(view.websiteConfig);
    return Object.freeze(view);
  });
  return mapped.some((row, index) => row !== rows[index]) ? Object.freeze(mapped) : rows;
}

export function communityDisplayState(state) {
  if (views.has(state)) return views.get(state);
  let result = state;
  const set = (key, value) => {
    if (value === state[key]) return;
    if (result === state) result = { ...state };
    result[key] = value;
  };
  for (const key of ['importedCommunities', 'churches', 'memberCommunities', 'tenantAccessDirectory', 'brandingDirectory']) {
    set(key, displayRows(state[key]));
  }
  if (state.cycleServiceAvailability) {
    const policy = state.cycleServiceAvailability;
    const tenants = displayRows(policy.tenants), communities = displayRows(policy.communities);
    if (tenants !== policy.tenants || communities !== policy.communities) {
      set('cycleServiceAvailability', Object.freeze({ ...policy, tenants, communities }));
    }
  }
  // The SQL store publishes immutable snapshots; cache per revision, never write renamed history back.
  if (result !== state) Object.freeze(result);
  views.set(state, result);
  return result;
}
