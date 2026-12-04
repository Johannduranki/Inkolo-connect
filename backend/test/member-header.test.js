import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL(`../../frontend/${name}`, import.meta.url), 'utf8');

test('member header keeps account actions and compact language selection', () => {
  const dashboard = read('src/app/dashboard.component.html').split('</header>')[0];
  assert.match(dashboard, /header appMemberBar class="compact-member-bar"/);
  assert.match(dashboard, /\(profile\)="profileOpen.set\(true\)"/);
  assert.match(dashboard, /\(signOut\)="logout\(\)"/);
  assert.match(read('src/app/payment-member-bar.component.ts'), /header appMemberBar class="compact-member-bar"/);
  const header = read('src/app/member-bar.component.html');
  assert.match(header, /app-language-selector \[compact\]="true"/);
  assert.match(header, /profile.emit\(\)/);
  assert.match(header, /signOut.emit\(\)/);
  assert.doesNotMatch(header, /resetServices\(\)/);
  assert.match(header, /<app-role-switcher /);
  assert.match(header, /class="my-community-button" \[href\]="communityUrl\(\)"/);
});

test('header stylesheet is shipped independently and protects narrow community controls', () => {
  assert.match(read('src/index.html'), /href="\/member-header.css"/);
  for (const page of ['src/index.html','public/cycle.html']) assert.match(read(page), /href="\/compact-member-bar\.css(?:\?v=[\w-]+)?"/);
  const css = read('public/member-header.css');
  assert.match(css, /@media\(max-width:640px\)/);
  assert.match(css, /app-role-switcher label \{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(css, /box-sizing:border-box;min-width:0/);
});
