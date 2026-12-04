import {Component, computed, input, output, signal} from '@angular/core';
import {User} from './auth.service';
import {MemberCommunity, communityPaymentsUrl} from './core/models/member-community.model';
import {LanguageComponent, TranslatePipe} from './language.component';
import {RoleSwitcherComponent} from './shared/components/role-switcher/role-switcher.component';
import {communityDisplayName} from '../../public/community-display-names.js';

@Component({
  selector: 'header[appMemberBar]', standalone: true,
  imports: [LanguageComponent, TranslatePipe, RoleSwitcherComponent],
  templateUrl: './member-bar.component.html'
})
export class MemberBarComponent {
  readonly member = input<MemberCommunity | null>(null);
  readonly user = input<User | null>(null);
  readonly monthly = input<string>();
  readonly picture = input<string | null | undefined>();
  readonly legacyLogo = input<string>();
  readonly stepup = input(false);
  readonly managing = input(false);
  readonly showCommunityLink = input(false);
  readonly communityUrl = computed(()=>{
    const id=this.member()?.churchId;
    return id ? '/community?communityId='+encodeURIComponent(id) : '';
  });
  readonly profile = output<void>();
  readonly signOut = output<void>();
  readonly paymentsUrl = communityPaymentsUrl;
  readonly failedLogo = signal('');
  readonly failedTenantLogo = signal('');
  readonly inkoloWebsite = computed(() => this.member()?.serviceConfiguration?.tenantId === 'tenant-inkolo');
  readonly name = computed(() => {
    const m = this.member();
    if (!m) return '';
    const id = m.serviceConfiguration?.id || m.churchId;
    return communityDisplayName(id, m.churchName);
  });
  readonly logo = computed(() => this.member()?.communityLogoUrl || this.legacyLogo() || '');
}
