export interface Church {
  id: string;
  name: string;
  denomination?: string;
  region?: string;
  province?: string;
  status: 'ACTIVE' | 'PENDING' | 'SUSPENDED';
  branding?: CommunityBranding;
}

export interface CommunityBranding {
  logoUrl?: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
}

export interface ChurchBranch {
  id: string;
  churchId: string;
  branchName: string;
  branchCode?: string;
  pastorName?: string;
  region?: string;
  province?: string;
  physicalAddress?: string;
  status: 'ACTIVE' | 'PENDING' | 'SUSPENDED';
}

export interface MemberCommunity {
  serviceConfiguration?: { id: string; tenantId: string; serviceCodes: string[]; walletFreeAccess?: boolean; funeralAvailable?: boolean } | null;
  tenantName?: string;
  tenantLogoUrl?: string;
  canManageCommunity?: boolean;
  communityLogoUrl?: string;
  communityPalette?: CommunityBranding | null;
  memberId: string;
  churchId: string;
  churchName: string;
  branchId?: string;
  branchName?: string;
}

export function communityPaymentsUrl(member: MemberCommunity | null): string {
  return member?.churchId ? '/payments/cycle?communityId=' + encodeURIComponent(member.churchId) : '/payments/cycle';
}
