import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, ServiceSubscription, User } from './auth.service';
import { ProfileModalComponent } from './profile-modal.component';
import { MemberBarComponent } from './member-bar.component';
import {
  Church,
  ChurchBranch,
  CommunityBranding,
  MemberCommunity
} from './core/models/member-community.model';
import { MemberCommunityService } from './core/services/member-community.service';
import {
  DailyScripture,
  DailyScriptureService
} from './core/services/daily-scripture.service';
import {
  CommunityMemberContact,
  DirectMemberMessage,
  MemberCommunicationService
} from './core/services/member-communication.service';
import { ProfileService } from './profile.service';
import { HttpClient } from '@angular/common/http';
import { membershipPayment } from '../../public/community-membership-payment.js';
import { EcosaEventsComponent } from './ecosa-events.component';

interface ChurchEvent {
  day: string;
  month: string;
  title: string;
  time: string;
  location: string;
  description: string;
}

interface PublishedEvent { id:string; title:string; date:string; venue:string; details:string }

interface CommunityChatMessage {
  author: string;
  initials: string;
  message: string;
  time: string;
  mine?: boolean;
}

@Component({
  selector: 'app-community',
  standalone: true,
  imports: [ReactiveFormsModule, ProfileModalComponent, MemberBarComponent, EcosaEventsComponent],
  templateUrl: './community.component.html',
  styleUrl: './community.component.css'
})
export class CommunityComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly communities = inject(MemberCommunityService);
  private readonly scriptures = inject(DailyScriptureService);
  private readonly memberCommunication = inject(MemberCommunicationService);
  readonly profiles = inject(ProfileService);

  readonly user = signal<User | null>(null);
  private readonly http = inject(HttpClient);
  readonly membershipPayment = signal<{ amount: string; url: string; ready: boolean } | null>(null);
  readonly membershipNotice = signal('');
  readonly profileOpen = signal(false);
  readonly subscriptions = signal<ServiceSubscription[]>([]);
  readonly walletBrandLogo = signal('');
  readonly walletBrandName = signal('Duranki');
  readonly openingService = signal<{
    serviceCode: string;
    name: string;
    image: string;
  } | null>(null);
  readonly kznccChurches = signal<Church[]>([]);
  readonly churchBranches = signal<ChurchBranch[]>([]);
  readonly memberCommunity = signal<MemberCommunity | null>(null);
  readonly churchSelection = new FormControl('', { nonNullable: true });
  readonly branchSelection = new FormControl('', { nonNullable: true });
  readonly churchLinkedMessage = signal('');
  readonly dailyScripture = signal<DailyScripture>(this.scriptures.getToday());
  readonly chatMessage = new FormControl('', { nonNullable: true });
  readonly memberSearch = new FormControl('', { nonNullable: true });
  readonly directMessage = new FormControl('', { nonNullable: true });
  readonly memberSearchResults = signal<CommunityMemberContact[]>([]);
  readonly directContacts = signal<CommunityMemberContact[]>([]);
  readonly selectedDirectMember = signal<CommunityMemberContact | null>(null);
  readonly directMessages = signal<DirectMemberMessage[]>([]);
  readonly directCommunicationNotice = signal('');
  readonly chatMessages = signal<CommunityChatMessage[]>([]);
  readonly announcements = [] as {category:string;title:string;summary:string;date:string;featured?:boolean}[];
  readonly serviceDetails: Record<string, { name: string; image: string; accent: string }> = {
    'build-up-balance': { name: 'Buy and Sell', image: '/service-buy-and-sell.png', accent: '#248fe5' },
    funeral: { name: 'Funeral Services', image: '/service-funeral-general.png', accent: '#2d963d' },
    community: { name: 'My Community', image: '/service-community.png', accent: '#58c91a' },
    referral: { name: 'Referral', image: '/service-referral.png', accent: '#16a34a' },
    'job-search': { name: 'Job Search', image: '/service-job-search.png', accent: '#1685ea' },
    'vas-services': { name: 'VAS Services', image: '/service-vas.png', accent: '#58c91a' },
    eduu: { name: 'EduU', image: '/service-education.png', accent: '#087ce8' },
    'vuma-fibre': { name: 'Vuma Force', image: '/service-vuma-fibre.png', accent: '#8c2be2' },
    'catch-a-ride': { name: 'Catch a Ride', image: '/service-catch-a-lift.png', accent: '#48b824' },
    'parcel-deliveries': { name: 'Deliveries', image: '/service-deliveries.svg', accent: '#007a79' },
    kzncc: { name: 'KZNCC', image: '/service-kzncc.png', accent: '#087ce8' },
    'keycha-properties': { name: 'Keytcha Properties', image: '/service-keycha-properties.png', accent: '#48b824' },
    wallet: { name: 'My Wallet', image: '/service-my-wallet.png', accent: '#087ce8' }
  };
  readonly communityShortcutCodes = [
    'referral',
    'build-up-balance',
    'keycha-properties',
    'catch-a-ride',
    'parcel-deliveries',
    'job-search',
    'kzncc',
    'vuma-fibre',
    'vas-services'
  ];
  readonly church = {
    name: 'The New Born Church',
    denomination: 'A welcoming faith community',
    address: '12 Community Road, Tugela',
    phone: '+27 00 000 0000',
    email: 'church@inkoloconnect.local',
    nextMass: {
      date: 'Sunday, 14 June 2026',
      time: '09:00',
      type: 'Sunday Mass',
      location: 'Main Church Hall',
      address: '12 Community Road, Tugela'
    },
    pastor: {
      name: 'Pastor Themba Mokoena',
      role: 'Lead Pastor',
      message: 'We look forward to welcoming every family to worship and fellowship together.'
    }
  };

  readonly events: ChurchEvent[] = [];
  readonly membershipLoaded = signal(false);
  readonly publishedEvents = signal<PublishedEvent[]>([]);
  readonly eventNotice = signal('');
  readonly savingEvent = signal(false);
  readonly adminRequested = this.route.snapshot.queryParamMap.get('workspace') === 'admin';
  adminWorkspace(): boolean { return this.adminRequested && this.memberCommunity()?.canManageCommunity === true; }
  private get scopeId(): string { return this.memberCommunity()?.churchId || ''; }
  publishEvent(form:HTMLFormElement): void {
    if (!this.adminWorkspace() || this.savingEvent() || !form.reportValidity()) return;
    const fields=new FormData(form),body={title:fields.get('title'),date:fields.get('date'),venue:fields.get('venue'),details:fields.get('details')};
    this.savingEvent.set(true);this.eventNotice.set('');
    this.http.post<PublishedEvent>('/api/platform/community/events',{...body,communityId:this.scopeId}).subscribe({
      next:event=>{this.publishedEvents.update(rows=>[...rows,event].sort((a,b)=>a.date.localeCompare(b.date)));form.reset();this.savingEvent.set(false);this.eventNotice.set('Event published to this community.');},
      error:()=>{this.savingEvent.set(false);this.eventNotice.set('Could not confirm publication. Refresh the events before retrying.');}
    });
  }

  ngOnInit(): void {
    this.profiles.load().subscribe();
    this.auth.getProfile().subscribe({
      next: (user) => {
        this.user.set(user);
        this.loadWalletBranding(user.id);
        this.communities.getMemberCommunity(String(user.id), this.route.snapshot.queryParamMap.get('communityId') ?? undefined).subscribe({next: (community) => {
          this.memberCommunity.set(community);
          this.membershipLoaded.set(true);
          if (community?.churchId) {
            this.loadDirectContacts();
            this.http.get<PublishedEvent[]>('/api/platform/community/events',{params:{communityId:community.churchId}}).subscribe({
              next:rows=>this.publishedEvents.set(rows),error:()=>this.eventNotice.set('Community events are unavailable. Refresh to retry.')
            });
          }
          if (community?.churchId && !user.communityMembershipAccess?.exempt) {
            this.http.get('/api/cycle/billing').subscribe({
              next: (billing) => this.membershipPayment.set(membershipPayment(billing, community.churchId)),
              error: () => this.membershipNotice.set('Membership payment status is unavailable. Please refresh to retry.')
            });
          }
          this.churchSelection.setValue(community?.churchId ?? '');
          this.branchSelection.setValue(community?.branchId ?? '');
          this.loadBranches(false);
        }, error: () => this.membershipNotice.set('Community details are unavailable. Please refresh to retry.')});
      },
      error: () => this.logout()
    });
    this.auth.getSubscriptions().subscribe({
      next: (subscriptions) => this.subscriptions.set(subscriptions)
    });
    this.communities.getActiveChurches().subscribe((churches) =>
      this.kznccChurches.set(churches)
    );
  }

  selectedKznccChurch(): Church | undefined {
    return this.kznccChurches().find(
      ({ id }) => id === this.memberCommunity()?.churchId
    );
  }

  communityBranding(): CommunityBranding {
    return this.memberCommunity()?.communityPalette ?? this.selectedKznccChurch()?.branding ?? {
      primaryColor: '#062d6b',
      secondaryColor: '#087ce8',
      accentColor: '#58c91a',
      backgroundColor: '#f2f8ff'
    };
  }

  communityHeading(): string {
    return this.communities.getCommunityHeading(this.memberCommunity());
  }

  isTradingCommunity(): boolean {
    const member = this.memberCommunity();
    const id = this.route.snapshot.queryParamMap.get('communityId') ?? member?.churchId;
    return ['trader-ilembe', 'community-ilembe-traders'].includes(id ?? '') ||
      /^(Traders KZN|Trader Connect)$/i.test(member?.churchName?.trim() ?? '');
  }

  traderInsight(): string {
    const insights = [
      'Keep accurate daily sales and expense records to understand your business.',
      'Listen to your customers and use their feedback to improve your service.',
      'Check stock regularly so your best-selling products stay available.',
      'Reliable suppliers, fair prices and visible products build repeat customers.',
      'Separate business money from personal spending.',
      'Clear prices and friendly service help build customer trust.',
      'Set a practical business goal and review your progress each week.'
    ];
    return insights[(this.dailyScripture().day - 1) % insights.length];
  }

  communityChangeEmailLink(): string {
    const user = this.user();
    const subject = 'Duranki community change request';
    const body = [
      'Hello Duranki Admin,',
      '',
      'Please assist me to change my registered church or community.',
      `Member: ${user ? `${user.firstName} ${user.lastName}` : ''}`,
      `Current community: ${this.communityHeading()}`,
      '',
      'Reason for change:',
      ''
    ].join('\n');
    return `mailto:admin@duranki.co.za?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  onChurchSelectionChange(): void {
    this.branchSelection.setValue('');
    this.churchLinkedMessage.set('');
    this.loadBranches(true);
  }

  confirmPrimaryChurch(): void {
    const churchId = this.churchSelection.value;
    const branchId = this.branchSelection.value;

    if (!churchId) {
      this.churchLinkedMessage.set('Please select a church.');
      return;
    }
    if (this.churchBranches().length > 0 && !branchId) {
      this.churchLinkedMessage.set('Please select a church branch.');
      return;
    }

    this.communities
      .subscribeMemberToCommunity(
        String(this.user()?.id ?? ''),
        churchId,
        branchId || undefined
      )
      .subscribe({
        next: (community) => {
          this.memberCommunity.set(community);
          this.churchLinkedMessage.set(
            'Your church and branch are confirmed. Future changes must be requested from Duranki Admin.'
          );
        },
        error: ({ error }) => {
          this.churchLinkedMessage.set(
            error?.message ?? 'Your community could not be confirmed.'
          );
        }
      });
  }

  private loadBranches(clearSelection: boolean): void {
    const churchId = this.churchSelection.value;
    if (!churchId) {
      this.churchBranches.set([]);
      return;
    }
    this.communities.getBranchesByChurch(churchId).subscribe((branches) => {
      this.churchBranches.set(branches);
      if (clearSelection) {
        this.branchSelection.setValue('');
      }
    });
  }

  activeServices() {
    return this.subscriptions()
      .filter((subscription) => subscription.status === 'active' &&
        (subscription.serviceCode !== 'wallet' || this.memberCommunity()?.serviceConfiguration?.serviceCodes.includes('wallet')))
      .map((subscription) => ({
        ...subscription,
        ...(this.serviceDetails[subscription.serviceCode] ?? {
          name: subscription.planLabel,
          image: '/duranki-up-logo.png',
          accent: '#087ce8'
        }),
        name:
          subscription.serviceCode === 'community'
            ? this.communityHeading()
            : this.serviceDetails[subscription.serviceCode]?.name ??
              subscription.planLabel
      }));
  }

  communityShortcutServices() {
    const activeByCode = new Map(
      this.activeServices().map((service) => [service.serviceCode, service])
    );

    return this.communityShortcutCodes
      .map((serviceCode) => activeByCode.get(serviceCode))
      .filter((service) => service !== undefined);
  }

  openServiceFromCommunity(service: {
    serviceCode: string;
    name: string;
    image: string;
  }): void {
    if (service.serviceCode === 'community') {
      return;
    }

    if (service.serviceCode === 'vuma-fibre') {
      window.location.href = '/vuma-fibre-service.html';
      return;
    }

    this.openingService.set(service);
    void this.router.navigate(['/dashboard/member'], {
      queryParams: {
        from: 'community',
        service: service.serviceCode,
        communityId: this.memberCommunity()?.churchId
      }
    });
  }

  handleActiveServiceClick(
    event: Event,
    service: {
      serviceCode: string;
      name: string;
      image: string;
    }
  ): void {
    if (service.serviceCode === 'community') {
      return;
    }
    event.preventDefault();
    this.openServiceFromCommunity(service);
  }

  subscriptionPrice(subscription: ServiceSubscription): string {
    return subscription.amountCents === 0
      ? 'Free'
      : `R${(subscription.amountCents / 100).toFixed(2)} / month`;
  }

  hasWallet(): boolean {
    return this.subscriptions().some(
      (subscription) => subscription.serviceCode === 'wallet' && subscription.status === 'active'
    );
  }

  private loadWalletBranding(userId: number): void {
    try {
      const saved = JSON.parse(
        localStorage.getItem(`inkolo_wallet_brand_${userId}`) ?? 'null'
      );
      this.walletBrandLogo.set(String(saved?.logo ?? ''));
      this.walletBrandName.set(String(saved?.team ?? 'Duranki'));
    } catch {
      this.walletBrandLogo.set('');
      this.walletBrandName.set('Duranki');
    }
  }

  sendMessage(): void {
    const message = this.chatMessage.value.trim();
    const user = this.user();

    if (!message || !user) {
      return;
    }

    this.chatMessages.update((messages) => [
      ...messages,
      {
        author: `${user.firstName} ${user.lastName}`,
        initials: `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`,
        message,
        time: new Intl.DateTimeFormat('en', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
        }).format(new Date()),
        mine: true
      }
    ]);
    this.chatMessage.setValue('');
  }

  searchCommunityMembers(): void {
    const query = this.memberSearch.value.trim();
    this.directCommunicationNotice.set('');
    if (query.length < 2) {
      this.memberSearchResults.set([]);
      return;
    }
    if(!this.scopeId) return;
    this.memberCommunication.searchMembers(query,this.scopeId).subscribe({
      next: (members) => this.memberSearchResults.set(members),
      error: ({ error }) =>
        this.directCommunicationNotice.set(
          error?.message ?? 'Member search is unavailable.'
        )
    });
  }

  addDirectContact(member: CommunityMemberContact): void {
    this.memberCommunication.addContact(member.id,this.scopeId).subscribe({
      next: (contact) => {
        this.directContacts.update((contacts) =>
          contacts.some(({ id }) => id === contact.id)
            ? contacts
            : [...contacts, contact].sort((a, b) =>
                a.fullName.localeCompare(b.fullName)
              )
        );
        this.openDirectConversation(contact);
        this.directCommunicationNotice.set(`${contact.fullName} was added.`);
      },
      error: ({ error }) =>
        this.directCommunicationNotice.set(
          error?.message ?? 'The member could not be added.'
        )
    });
  }

  openDirectConversation(member: CommunityMemberContact): void {
    this.selectedDirectMember.set(member);
    this.directCommunicationNotice.set('');
    this.memberCommunication.getConversation(member.id,this.scopeId).subscribe({
      next: (messages) => this.directMessages.set(messages),
      error: ({ error }) =>
        this.directCommunicationNotice.set(
          error?.message ?? 'The conversation could not be loaded.'
        )
    });
  }

  sendDirectMessage(): void {
    const contact = this.selectedDirectMember();
    const text = this.directMessage.value.trim();
    if (!contact || !text) return;
    this.memberCommunication.sendMessage(contact.id, text,this.scopeId).subscribe({
      next: (message) => {
        this.directMessages.update((messages) => [...messages, message]);
        this.directMessage.setValue('');
      },
      error: ({ error }) =>
        this.directCommunicationNotice.set(
          error?.message ?? 'The message could not be sent.'
        )
    });
  }

  directMessageIsMine(message: DirectMemberMessage): boolean {
    return message.senderUserId === String(this.user()?.id ?? '');
  }

  directMessageTime(message: DirectMemberMessage): string {
    return new Intl.DateTimeFormat('en-ZA', {
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(message.sentAt));
  }

  contactInitials(contact: CommunityMemberContact): string {
    return `${contact.firstName.charAt(0)}${contact.lastName.charAt(0)}`;
  }

  private loadDirectContacts(): void {
    this.memberCommunication.getContacts(this.scopeId).subscribe({
      next: (contacts) => this.directContacts.set(contacts)
    });
  }

  backToDashboard(): void {
    void this.router.navigate(['/dashboard/member'], {
      queryParams: { from: 'community', communityId: this.memberCommunity()?.churchId ?? this.route.snapshot.queryParamMap.get('communityId') }
    });
  }

  logout(): void {
    this.auth.logout();
    void this.router.navigate(['/login']);
  }
}
