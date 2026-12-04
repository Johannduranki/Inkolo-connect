import {Component, HostListener, inject, signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {AuthService, User} from './auth.service';
import {MemberBarComponent} from './member-bar.component';
import {MemberCommunity} from './core/models/member-community.model';
import {MemberCommunityService} from './core/services/member-community.service';
import {ProfileService} from './profile.service';

@Component({
  selector:'duranki-payment-header', standalone:true, imports:[MemberBarComponent],
  template:`<header appMemberBar class="compact-member-bar" [showCommunityLink]="true" [member]="member()" [user]="user()"
    [monthly]="monthly()" [stepup]="stepup()" [picture]="profiles.profile().profilePhoto"
    (profile)="openProfile()" (signOut)="logout()"></header>`
})
export class PaymentMemberBarComponent {
  private readonly auth=inject(AuthService);
  private readonly communities=inject(MemberCommunityService);
  private readonly http=inject(HttpClient);
  readonly profiles=inject(ProfileService);
  readonly member=signal<MemberCommunity|null>(null);
  readonly user=signal<User|null>(null);
  readonly monthly=signal<string|undefined>(undefined);
  readonly stepup=signal(false);
  private scope:string|undefined;
  ngOnInit(){
    this.auth.getProfile().subscribe({next:user=>{this.user.set(user);this.refreshScope();},error:()=>{}});
    this.profiles.load().subscribe({error:()=>{}});
    this.http.get<{hasHistory:boolean}>('/api/stepup-history/access').subscribe({next:r=>this.stepup.set(r.hasHistory===true),error:()=>{}});
  }
  @HostListener('window:duranki-payment-community') refreshScope(){
    if(!this.user())return;
    const id=(document.getElementById('billing-community') as HTMLSelectElement|null)?.value || new URLSearchParams(location.search).get('communityId') || '';
    if(id===this.scope)return;
    this.scope=id;this.member.set(null);this.monthly.set(undefined);
    this.communities.getMemberCommunity(String(this.user()!.id),id).subscribe({next:m=>{if(this.scope===id)this.member.set(m);},error:()=>{}});
    this.auth.getSubscriptions(id).subscribe({next:rows=>{
      if(this.scope===id)this.monthly.set('R'+(rows.filter(s=>s.status==='active'||s.provider==='funeral'&&s.status==='pending').reduce((n,s)=>n+s.amountCents,0)/100).toFixed(2)+' p/m');
    },error:()=>{}});
  }
  openProfile(){const q=new URLSearchParams({profile:'1'});if(this.scope)q.set('communityId',this.scope);location.assign('/dashboard/member?'+q);}
  logout(){this.auth.logout();location.assign('/login');}
}
