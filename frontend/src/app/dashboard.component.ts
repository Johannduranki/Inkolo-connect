import { DatePipe, DecimalPipe, NgStyle } from '@angular/common';
import {TranslatePipe} from './language.component';
import { memberCapabilities, reconcileMemberCatalogue, scopedMemberCatalogue, programmeContext, canonicalMemberCode } from '../../public/member-service-catalogue.js';
import { resolveCommunityConfiguration } from '../../public/tenant-service-policy.js';
import { ChangeDetectorRef, Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { switchMap } from 'rxjs';
import {
  AuthService,
  ServiceSubscription,
  User
} from './auth.service';
import { ProfileModalComponent } from './profile-modal.component';
import { MemberBarComponent } from './member-bar.component';
import { Church, ChurchBranch, MemberCommunity } from './core/models/member-community.model';
import { MemberCommunityService } from './core/services/member-community.service';
import {
  BuySellChatConversation,
  BuySellChatMessage,
  BuySellCondition,
  BuySellListing,
  BuySellPaymentRequest
} from './features/buy-sell/models/buy-sell.model';
import { BuySellService } from './features/buy-sell/services/buy-sell.service';
import { BuySellChatService } from './features/buy-sell/services/buy-sell-chat.service';
import { BuySellPaymentService } from './features/buy-sell/services/buy-sell-payment.service';
import {
  PropertyConversation,
  PropertyListing,
  PropertyListingType,
  PropertyMessage,
  PropertyType
} from './features/keytcha-properties/models/property-listing.model';
import { KeytchaPropertiesService } from './features/keytcha-properties/services/keytcha-properties.service';
import {
  EmploymentType,
  JobApplication,
  JobChatConversation,
  JobChatMessage,
  JobListing as JobSearchListing,
  JobPaymentRequest
} from './features/job-search/models/job-search.model';
import { JobListingService } from './features/job-search/services/job-listing.service';
import { JobApplicationService } from './features/job-search/services/job-application.service';
import { JobChatService } from './features/job-search/services/job-chat.service';
import { JobPaymentService } from './features/job-search/services/job-payment.service';
import { ProfileService } from './profile.service';
import {
  AirtimeDataPurchase,
  DataBundle,
  SavedBeneficiary
} from './features/vas/models/vas.model';
import { AirtimeDataService } from './features/vas/services/airtime-data.service';
import { ElectricityService } from './features/vas/services/electricity.service';
import { BeneficiaryService } from './features/vas/services/beneficiary.service';
import { WalletService } from './core/services/wallet.service';
import {
  MemberReferral,
  ReferralService
} from './core/services/referral.service';
import {
  AvailableLift,
  RideRequest
} from './features/catch-a-ride/models/catch-a-ride.model';
import { CatchARideService } from './features/catch-a-ride/services/catch-a-ride.service';
import {
  BusinessProfile,
  BusinessService
} from './core/models/business-profile.model';
import { BusinessProfileService } from './core/services/business-profile.service';

interface Service {
  canonicalCode?: string;
  catalogueStatus?: string;
  catalogueDetail?: string;
  catalogueBlocked?: boolean;
  catalogueConfigured?: boolean;
  catalogueRoute?: string;
  code: string;
  name: string;
  description: string;
  image: string;
  accent: string;
  tag: string;
  availability: 'available' | 'coming-soon';
  billingNote: string;
  plans: ServicePlan[];
  application?: boolean;
}

interface ServicePlan {
  code: string;
  name: string;
  price: string;
  description: string;
  provider?: string;
  image?: string;
}

interface Announcement {
  category: string;
  title: string;
  summary: string;
  date: string;
  featured?: boolean;
}

interface ChatMessage {
  author: string;
  initials: string;
  message: string;
  time: string;
  mine?: boolean;
}

interface AssistantMessage {
  role: 'assistant' | 'user';
  text: string;
}

interface WalletTransaction {
  description: string;
  date: string;
  amount: number;
}

interface VumaDataBundle {
  code: string;
  name: string;
  dataSize: string;
  price: number;
  validity: string;
}

interface VumaPublicity {
  active: boolean;
  title: string;
  message: string;
  image: string;
  link: string;
}

interface UpcomingWalletSpending {
  serviceCode: string;
  serviceName: string;
  planName: string;
  amount: number;
}

type WalletAction =
  | 'topup'
  | 'cashout'
  | 'transfer'
  | 'airtime'
  | 'data'
  | 'electricity'
  | 'bills'
  | 'vouchers'
  | 'merchant'
  | 'scanqr'
  | 'showqr'
  | 'tapnfc'
  | 'request'
  | 'beneficiary'
  | 'statement';

interface WalletOperatorFunction {
  code: WalletAction;
  title: string;
  description: string;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    TranslatePipe,
    DatePipe,
    DecimalPipe,
    NgStyle,
    ReactiveFormsModule,
    ProfileModalComponent,
    MemberBarComponent
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css'
})
export class DashboardComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private catalogueRequest = 0;
  private catalogueLoaded = false;
  private subscriptionsLoaded = false;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly communities = inject(MemberCommunityService);
  private readonly buySell = inject(BuySellService);
  private readonly buySellChats = inject(BuySellChatService);
  private readonly buySellPayments = inject(BuySellPaymentService);
  private readonly keytchaProperties = inject(KeytchaPropertiesService);
  private readonly jobListingService = inject(JobListingService);
  private readonly jobApplications = inject(JobApplicationService);
  private readonly jobChats = inject(JobChatService);
  private readonly jobPayments = inject(JobPaymentService);
  readonly profiles = inject(ProfileService);
  private readonly airtimeData = inject(AirtimeDataService);
  private readonly electricity = inject(ElectricityService);
  private readonly beneficiaries = inject(BeneficiaryService);
  private readonly walletService = inject(WalletService);
  private readonly referrals = inject(ReferralService);
  private readonly catchARide = inject(CatchARideService);
  private readonly businesses = inject(BusinessProfileService);
  private readonly sanitizer = inject(DomSanitizer);
  private requestedServiceCode = '';
  private readonly scopedShortcuts: Record<string,string> = {wallet:'wallet','build-up-balance':'marketplace','job-search':'jobs'};
  private returnToCommunityOnClose = false;

  readonly user = signal<User | null>(null);
  readonly communityServiceEntry = signal(false);
  readonly profileOpen = signal(false);
  readonly subscriptions = signal<ServiceSubscription[]>([]);
  readonly selectedService = signal<Service | null>(null);
  readonly selectedPlanCode = signal('');
  readonly funeralInkoloPlan = signal<'single' | 'family' | ''>('');
  readonly africanBankFuneralSelected = signal(false);
  readonly communityChurches = signal<Church[]>([]);
  readonly communityBranches = signal<ChurchBranch[]>([]);
  readonly memberCommunity = signal<MemberCommunity | null>(null);
  readonly communityChurchId = new FormControl('', { nonNullable: true });
  readonly communityBranchId = new FormControl('', { nonNullable: true });
  readonly subscriptionLoading = signal(false);
  readonly resetLoading = signal(false);
  readonly subscriptionError = signal('');
  readonly termsAccepted = signal(false);
  readonly vumaSharingConsent = signal(false);
  readonly referralFirstName = new FormControl('', { nonNullable: true });
  readonly referralLastName = new FormControl('', { nonNullable: true });
  readonly referralTelephone = new FormControl('', { nonNullable: true });
  readonly referralOutgoing = signal<MemberReferral[]>([]);
  readonly referralIncoming = signal<MemberReferral[]>([]);
  readonly referralNotice = signal('');
  readonly rideLocationLoading = signal(false);
  readonly rideLocationReady = signal(false);
  readonly rideLocationError = signal('');
  readonly rideLatitude = signal(0);
  readonly rideLongitude = signal(0);
  readonly rideMapEmbedUrl = signal<SafeResourceUrl | null>(null);
  readonly availableLifts = signal<AvailableLift[]>([]);
  readonly selectedLift = signal<AvailableLift | null>(null);
  readonly outgoingRideRequests = signal<RideRequest[]>([]);
  readonly incomingRideRequests = signal<RideRequest[]>([]);
  readonly rideNotice = signal('');
  readonly rideMode = signal<'catch' | 'give'>('catch');
  readonly myLiftOffer = signal<AvailableLift | null>(null);
  readonly liftVehicle = new FormControl('', { nonNullable: true });
  readonly liftRegistration = new FormControl('', { nonNullable: true });
  readonly liftSeats = new FormControl('1', { nonNullable: true });
  readonly liftDestination = new FormControl('', { nonNullable: true });
  readonly liftDeparture = new FormControl('', { nonNullable: true });
  readonly liftBusinessId = new FormControl('', { nonNullable: true });
  readonly businessCenterOpen = signal(false);
  readonly businessProfiles = signal<BusinessProfile[]>([]);
  readonly businessServicesSelected = signal<BusinessService[]>([]);
  readonly businessNotice = signal('');
  readonly businessName = new FormControl('', { nonNullable: true });
  readonly businessRegistration = new FormControl('', { nonNullable: true });
  readonly businessTelephone = new FormControl('', { nonNullable: true });
  readonly businessEmail = new FormControl('', { nonNullable: true });
  readonly businessArea = new FormControl('', { nonNullable: true });
  readonly businessDescription = new FormControl('', { nonNullable: true });
  readonly bulkBusinessId = new FormControl('', { nonNullable: true });
  readonly bulkBusinessService = new FormControl<BusinessService>('BUY_SELL', {
    nonNullable: true
  });
  readonly bulkBusinessRows = new FormControl('', { nonNullable: true });
  readonly listingBusinessId = new FormControl('', { nonNullable: true });
  readonly propertyBusinessId = new FormControl('', { nonNullable: true });
  readonly jobBusinessId = new FormControl('', { nonNullable: true });
  readonly walletOpen = signal(false);
  readonly walletBrandingOpen = signal(false);
  readonly walletBrandTeam = signal('');
  readonly walletBrandLogo = signal('');
  readonly walletBrandColor = signal('#087ce8');
  readonly walletBrandNotice = signal('');
  readonly footballTeamPresets = [
    { name: 'Kaizer Chiefs', badge: 'KC', color: '#dca900' },
    { name: 'Orlando Pirates', badge: 'OP', color: '#111827' },
    { name: 'Mamelodi Sundowns', badge: 'MS', color: '#e1c800' },
    { name: 'AmaZulu FC', badge: 'AFC', color: '#087a3e' },
    { name: 'SuperSport United', badge: 'SSU', color: '#1753a6' },
    { name: 'Stellenbosch FC', badge: 'SFC', color: '#9c1c2b' }
  ];
  readonly walletAction = signal<WalletAction | null>(null);
  readonly walletActionLoading = signal(false);
  readonly walletActionNotice = signal('');
  readonly walletOperatorFunctions: WalletOperatorFunction[] = [
    { code: 'topup', title: 'Top Up', description: 'Bank card, voucher or EFT' },
    { code: 'transfer', title: 'Send Money', description: 'Member wallet transfer' },
    { code: 'cashout', title: 'Cash Out', description: 'Bank account withdrawal' },
    { code: 'airtime', title: 'Buy Airtime', description: 'All mobile networks' },
    { code: 'data', title: 'Buy Data', description: 'Bundles and validity' },
    { code: 'electricity', title: 'Electricity', description: 'Prepaid token purchase' },
    { code: 'bills', title: 'Pay Bills', description: 'Account, school, church or policy' },
    { code: 'vouchers', title: 'Vouchers', description: 'Food, retail and gaming' },
    { code: 'merchant', title: 'Merchant Pay', description: 'QR or reference payment' },
    { code: 'scanqr', title: 'Scan QR', description: 'Pay merchant or send money' },
    { code: 'showqr', title: 'Show My QR', description: 'Receive money instantly' },
    { code: 'tapnfc', title: 'Tap NFC', description: 'Tap phone/card to pay' },
    { code: 'request', title: 'Request Money', description: 'Ask another member to pay' },
    { code: 'beneficiary', title: 'Beneficiaries', description: 'Save people and meters' },
    { code: 'statement', title: 'Statements', description: 'Download or email history' }
  ];
  readonly walletAmount = new FormControl('', { nonNullable: true });
  readonly walletOperatorTarget = new FormControl('', { nonNullable: true });
  readonly walletOperatorProvider = new FormControl('Vodacom', { nonNullable: true });
  readonly walletOperatorProduct = new FormControl('Wallet transfer', { nonNullable: true });
  readonly africanBankAccountHolder = new FormControl('', { nonNullable: true });
  readonly africanBankAccountNumber = new FormControl('', { nonNullable: true });
  readonly africanBankAccountType = new FormControl<'SAVINGS' | 'CURRENT'>('SAVINGS', {
    nonNullable: true
  });
  readonly walletRecipientTelephone = new FormControl('', { nonNullable: true });
  readonly walletTransferReference = new FormControl('', { nonNullable: true });
  readonly vasPurchaseComplete = signal('');
  readonly vasAccount = new FormControl('', { nonNullable: true });
  readonly vasConfirmAccount = new FormControl('', { nonNullable: true });
  readonly vasAmount = new FormControl('', { nonNullable: true });
  readonly vasBuyingFor = new FormControl<'MYSELF' | 'SOMEONE_ELSE'>('MYSELF', {
    nonNullable: true
  });
  readonly vasRecipientName = new FormControl('', { nonNullable: true });
  readonly vasNetwork = new FormControl<AirtimeDataPurchase['network']>('VODACOM', {
    nonNullable: true
  });
  readonly vasPurchaseType = new FormControl<'AIRTIME' | 'DATA' | 'COMBO'>('AIRTIME', {
    nonNullable: true
  });
  readonly vasProvider = new FormControl('Eskom', { nonNullable: true });
  readonly vasBundleName = new FormControl('', { nonNullable: true });
  readonly vasSaveBeneficiary = new FormControl(false, { nonNullable: true });
  readonly vasSelectedBeneficiary = new FormControl('', { nonNullable: true });
  readonly vasNetworks = signal<string[]>([]);
  readonly vasProviders = signal<string[]>([]);
  readonly vasBundles = signal<DataBundle[]>([]);
  readonly savedVasBeneficiaries = signal<SavedBeneficiary[]>([]);
  readonly vumaDataBundles = signal<VumaDataBundle[]>([
    { code: 'vf-20gb', name: 'Vuma Force 20 GB Top-Up', dataSize: '20 GB', price: 99, validity: '30 days' },
    { code: 'vf-50gb', name: 'Vuma Force 50 GB Top-Up', dataSize: '50 GB', price: 199, validity: '30 days' },
    { code: 'vf-100gb', name: 'Vuma Force 100 GB Top-Up', dataSize: '100 GB', price: 349, validity: '30 days' }
  ]);
  readonly selectedVumaDataBundle = new FormControl('vf-50gb', { nonNullable: true });
  readonly vumaFibreAccount = new FormControl('', { nonNullable: true });
  readonly vumaDataPurchaseComplete = signal('');
  readonly vumaMicroIspOpen = signal(false);
  readonly vumaMicroIspSubmitted = signal('');
  readonly vumaMicroIspName = new FormControl('', { nonNullable: true });
  readonly vumaMicroIspPhone = new FormControl('', { nonNullable: true });
  readonly vumaMicroIspArea = new FormControl('', { nonNullable: true });
  readonly vumaMicroIspSize = new FormControl('20ft standard unit', { nonNullable: true });
  readonly vumaMicroIspNotes = new FormControl('', { nonNullable: true });
  private readonly vumaPublicityKey = 'inkolo_vuma_publicity';
  private readonly defaultVumaPublicity: VumaPublicity = {
    active: true,
    title: 'Bruno Mars: The Romantic Tour',
    message: 'Vumatel presents Bruno Mars live in South Africa at FNB Stadium, Johannesburg.',
    image: '/vuma-bruno-mars-publicity.png',
    link: 'https://vumatel.co.za'
  };
  readonly vumaPublicity = signal<VumaPublicity>(this.defaultVumaPublicity);
  readonly walletBalance = signal(0);
  readonly walletLoadNotice = signal('');
  readonly walletTransactions = signal<WalletTransaction[]>([]);
  readonly marketplaceOpen = signal(false);
  readonly listingFormOpen = signal(false);
  readonly listingImage = signal('');
  readonly listingTitle = new FormControl('', { nonNullable: true });
  readonly listingDescription = new FormControl('', { nonNullable: true });
  readonly listingPrice = new FormControl('', { nonNullable: true });
  readonly listingCategory = new FormControl('Other', { nonNullable: true });
  readonly listingCondition = new FormControl<BuySellCondition>('SECOND_HAND', {
    nonNullable: true
  });
  readonly listingArea = new FormControl('', { nonNullable: true });
  readonly marketplaceListings = signal<BuySellListing[]>([]);
  readonly marketplaceListState = signal<'loading'|'ready'|'filtered'|'error'>('loading');
  private marketplaceRequest = 0;
  readonly marketplaceSearch = new FormControl('', { nonNullable: true });
  readonly marketplaceArea = new FormControl('', { nonNullable: true });
  readonly marketplaceCategory = new FormControl('', { nonNullable: true });
  readonly marketplaceCondition = new FormControl('', { nonNullable: true });
  readonly marketplaceMinPrice = new FormControl('', { nonNullable: true });
  readonly marketplaceMaxPrice = new FormControl('', { nonNullable: true });
  readonly marketplaceCommunity = new FormControl('', { nonNullable: true });
  readonly marketplaceRating = new FormControl('', { nonNullable: true });
  readonly marketplaceStatus = new FormControl('AVAILABLE', { nonNullable: true });
  readonly selectedMarketplaceListing = signal<BuySellListing | null>(null);
  readonly marketplaceConversation = signal<BuySellChatConversation | null>(null);
  readonly marketplaceConversations = signal<BuySellChatConversation[]>([]);
  readonly marketplaceMessages = signal<BuySellChatMessage[]>([]);
  readonly marketplacePaymentRequests = signal<BuySellPaymentRequest[]>([]);
  readonly marketplaceChatText = new FormControl('', { nonNullable: true });
  readonly marketplaceRequestAmount = new FormControl('', { nonNullable: true });
  readonly marketplaceNotice = signal('');
  readonly buySellCategories = [
    'Electronics',
    'Phones',
    'Furniture',
    'Clothing',
    'Appliances',
    'Vehicles / parts',
    'Building materials',
    'Household goods',
    'Baby items',
    'Tools',
    'Books',
    'Food items',
    'Other'
  ];
  readonly propertyMarketplaceOpen = signal(false);
  readonly propertyFormOpen = signal(false);
  readonly propertyImage = signal('');
  readonly propertyTitle = new FormControl('', { nonNullable: true });
  readonly propertyDescription = new FormControl('', { nonNullable: true });
  readonly propertyListingType = new FormControl<PropertyListingType>('RENT', {
    nonNullable: true
  });
  readonly propertyType = new FormControl<PropertyType>('HOUSE', {
    nonNullable: true
  });
  readonly propertyPrice = new FormControl('', { nonNullable: true });
  readonly propertyBedrooms = new FormControl('1', { nonNullable: true });
  readonly propertyBathrooms = new FormControl('1', { nonNullable: true });
  readonly propertyParking = new FormControl('0', { nonNullable: true });
  readonly propertyArea = new FormControl('', { nonNullable: true });
  readonly propertyAddress = new FormControl('', { nonNullable: true });
  readonly propertyListings = signal<PropertyListing[]>([]);
  readonly propertySearch = new FormControl('', { nonNullable: true });
  readonly propertyFilterListingType = new FormControl('', { nonNullable: true });
  readonly propertyFilterType = new FormControl('', { nonNullable: true });
  readonly propertyFilterArea = new FormControl('', { nonNullable: true });
  readonly propertyFilterMinPrice = new FormControl('', { nonNullable: true });
  readonly propertyFilterMaxPrice = new FormControl('', { nonNullable: true });
  readonly propertyFilterBedrooms = new FormControl('', { nonNullable: true });
  readonly propertyFilterStatus = new FormControl('AVAILABLE', { nonNullable: true });
  readonly selectedProperty = signal<PropertyListing | null>(null);
  readonly propertyConversation = signal<PropertyConversation | null>(null);
  readonly propertyConversations = signal<PropertyConversation[]>([]);
  readonly propertyMessages = signal<PropertyMessage[]>([]);
  readonly propertyChatText = new FormControl('', { nonNullable: true });
  readonly propertyNotice = signal('');
  readonly propertyTypes: { value: PropertyType; label: string }[] = [
    { value: 'HOUSE', label: 'House' },
    { value: 'APARTMENT', label: 'Apartment' },
    { value: 'ROOM', label: 'Room' },
    { value: 'TOWNHOUSE', label: 'Townhouse' },
    { value: 'LAND', label: 'Land' },
    { value: 'COMMERCIAL', label: 'Commercial property' }
  ];
  readonly jobsOpen = signal(false);
  readonly jobFormOpen = signal(false);
  readonly jobTitle = new FormControl('', { nonNullable: true });
  readonly jobCompany = new FormControl('', { nonNullable: true });
  readonly jobLocation = new FormControl('', { nonNullable: true });
  readonly jobType = new FormControl<EmploymentType>('FULL_TIME', { nonNullable: true });
  readonly jobSalary = new FormControl('', { nonNullable: true });
  readonly jobDescription = new FormControl('', { nonNullable: true });
  readonly jobCategory = new FormControl('Other', { nonNullable: true });
  readonly jobWorkMode = new FormControl<'REMOTE' | 'ON_SITE' | 'HYBRID'>('ON_SITE', { nonNullable: true });
  readonly jobPaymentFrequency = new FormControl<'HOURLY' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'ONCE_OFF'>('MONTHLY', { nonNullable: true });
  readonly jobListings = signal<JobSearchListing[]>([]);
  readonly jobSearch = new FormControl('', { nonNullable: true });
  readonly jobFilterArea = new FormControl('', { nonNullable: true });
  readonly jobFilterCategory = new FormControl('', { nonNullable: true });
  readonly jobFilterEmployment = new FormControl('', { nonNullable: true });
  readonly jobFilterWorkMode = new FormControl('', { nonNullable: true });
  readonly jobFilterMinPay = new FormControl('', { nonNullable: true });
  readonly jobFilterMaxPay = new FormControl('', { nonNullable: true });
  readonly jobFilterCommunity = new FormControl('', { nonNullable: true });
  readonly jobFilterStatus = new FormControl('OPEN', { nonNullable: true });
  readonly selectedJob = signal<JobSearchListing | null>(null);
  readonly jobConversation = signal<JobChatConversation | null>(null);
  readonly jobMessages = signal<JobChatMessage[]>([]);
  readonly jobPaymentRequests = signal<JobPaymentRequest[]>([]);
  readonly myJobApplications = signal<JobApplication[]>([]);
  readonly jobApplicationMessage = new FormControl('', { nonNullable: true });
  readonly jobChatText = new FormControl('', { nonNullable: true });
  readonly jobPaymentAmount = new FormControl('', { nonNullable: true });
  readonly jobNotice = signal('');
  readonly jobCategories = [
    'Cleaning', 'Gardening', 'Security', 'Plumbing', 'Electrical', 'Childcare',
    'Driving', 'Admin', 'Construction', 'General work', 'Skilled trade',
    'Professional service', 'Domestic work', 'Delivery', 'Maintenance', 'Sales',
    'Call centre', 'IT / computer work', 'Other'
  ];
  readonly bankConfirmationFile = signal<File | null>(null);
  readonly idDocumentFile = signal<File | null>(null);
  readonly stepUpApplicationStatus = signal<'submitted' | null>(null);
  readonly assistantOpen = signal(false);
  readonly assistantQuestion = new FormControl('', { nonNullable: true });
  readonly assistantMessages = signal<AssistantMessage[]>([
    {
      role: 'assistant',
      text: 'Hello! I am the Duranki assistant. Ask me about services, subscriptions or your account.'
    }
  ]);
  readonly announcements: Announcement[] = [];
  readonly chatMessage = new FormControl('', { nonNullable: true });
  readonly chatMessages = signal<ChatMessage[]>([]);
  readonly services: Service[] = [
    {
      code: 'loans',
      name: 'Loans',
      description: 'Loan applications are not yet connected. This service is awaiting setup.',
      image: '/service-wallet.png',
      accent: '#007c94',
      tag: 'Finance',
      availability: 'coming-soon',
      billingNote: 'Loan applications, approvals and payouts are not yet available.',
      plans: []
    },
    {
      code: 'build-up-balance',
      name: 'Buy and Sell',
      description: 'Buy, sell and exchange products with trusted community members.',
      image: '/service-buy-and-sell.png',
      accent: '#248fe5',
      tag: 'Marketplace',
      availability: 'available',
      billingNote: 'Join the community marketplace to buy and sell products.',
      plans: [
        {
          code: 'free',
          name: 'Buy and Sell access',
          price: 'Free',
          description: 'Activate access to buy and sell with community members.'
        }
      ]
    },
    {
      code: 'funeral',
      name: 'Funeral Services',
      description: 'Access community-based funeral services and protection for your family.',
      image: '/service-funeral-general.png',
      accent: '#2d963d',
      tag: 'Family protection',
      availability: 'available',
      billingNote: 'Choose the cover that fits your household.',
      plans: [
        {
          code: 'single',
          name: 'Single subscription',
          price: 'R50',
          description: 'Inkolo Funeral Cover for one member.',
          provider: 'Inkolo Funeral Cover',
          image: '/service-funeral-general.png'
        },
        {
          code: 'family',
          name: 'Family subscription',
          price: 'R75',
          description: 'Inkolo Funeral Cover for the family.',
          provider: 'Inkolo Funeral Cover',
          image: '/service-funeral-general.png'
        },
        {
          code: 'african-bank',
          name: 'African Bank Funeral Cover',
          price: 'R25',
          description: 'Affordable funeral cover offered through African Bank.',
          provider: 'African Bank',
          image: '/service-african-bank-funeral.png'
        }
      ]
    },
    {
      code: 'community',
      name: 'My Community',
      description: 'Connect with your community, share updates and participate locally.',
      image: '/service-community.png',
      accent: '#58c91a',
      tag: 'Community',
      availability: 'available',
      billingNote: 'Add community friends and stay connected.',
      plans: [
        {
          code: 'free',
          name: 'Community access',
          price: 'Free',
          description: 'Connect with and add friends from your community.'
        }
      ]
    },
    {
      code: 'referral',
      name: 'Referral',
      description: 'Invite new members, grow the network and earn referral rewards.',
      image: '/service-referral.png',
      accent: '#16a34a',
      tag: 'Invite & earn',
      availability: 'available',
      billingNote: 'Earn R0.50 per month for every active person you refer.',
      plans: [
        {
          code: 'free',
          name: 'Referral access',
          price: 'Free',
          description: 'Receive R0.50 monthly per active referred member.'
        }
      ]
    },
    {
      code: 'job-search',
      name: 'Job Search',
      description: 'Discover local job opportunities and connect with potential employers.',
      image: '/service-job-search.png',
      accent: '#1685ea',
      tag: 'Employment',
      availability: 'available',
      billingNote: 'Browse employment opportunities available to the community.',
      plans: [
        {
          code: 'free',
          name: 'Job Search access',
          price: 'Free',
          description: 'Browse job listings and employment opportunities.'
        }
      ]
    },
    {
      code: 'vas-services',
      name: 'VAS Services',
      description: 'Buy essential prepaid services quickly and securely.',
      image: '/service-vas.png',
      accent: '#58c91a',
      tag: 'Everyday services',
      availability: 'available',
      billingNote: 'Choose the prepaid service you need.',
      plans: [
        {
          code: 'free',
          name: 'VAS Services access',
          price: 'Free',
          description: 'Activate VAS Services to buy airtime, data and electricity.'
        },
        {
          code: 'airtime-data',
          name: 'Buy Airtime or Data',
          price: 'Pay as you go',
          description: 'Purchase airtime or mobile data.',
          image: '/service-airtime-data.png'
        },
        {
          code: 'electricity',
          name: 'Prepaid Electricity',
          price: 'Pay as you go',
          description: 'Purchase prepaid electricity securely.',
          image: '/service-prepaid-electricity.png'
        }
      ]
    },
    {
      code: 'vuma-fibre',
      name: 'Vuma Force',
      description: 'Explore fibre connectivity, education access and data services from Vuma.',
      image: '/service-vuma-fibre.png',
      accent: '#a62ee8',
      tag: 'Connectivity and services',
      availability: 'available',
      billingNote: 'Register for Vuma Force and open Vuma services.',
      plans: [
        {
          code: 'free',
          name: 'Vuma Force enquiry',
          price: 'Free enquiry',
          description: 'Explore availability and register your interest.'
        }
      ]
    },
    {
      code: 'catch-a-ride',
      name: 'Catch a Ride',
      description: 'Find or offer a local lift.',
      image: '/service-catch-a-lift.png',
      accent: '#58c91a',
      tag: 'Transport',
      availability: 'available',
      billingNote: '',
      plans: []
    },
    {
      code: 'kzncc',
      name: 'KZNCC Christian Council',
      description: 'Access KZNCC community services, support and member advantages.',
      image: '/service-kzncc.png',
      accent: '#087ce8',
      tag: 'Community membership',
      availability: 'available',
      billingNote: 'Join KZNCC for R7 per month.',
      plans: [
        {
          code: 'monthly',
          name: 'KZNCC monthly membership',
          price: 'R7 / month',
          description: 'Access all KZNCC community services and advantages.'
        }
      ]
    },
    {
      code: 'keycha-properties',
      name: 'Keytcha Properties',
      description: 'Explore property listings and connect with property owners and agents.',
      image: '/service-keycha-properties.png',
      accent: '#248fe5',
      tag: 'Property',
      availability: 'available',
      billingNote: 'Find, list and explore property opportunities.',
      plans: [
        {
          code: 'free',
          name: 'Property marketplace access',
          price: 'Free',
          description: 'Activate access to explore and list properties.'
        }
      ]
    },
    {
      code: 'wallet',
      name: 'Wallet',
      description: 'Manage your Duranki funds, balances and transactions in one place.',
      image: '/service-my-wallet.png',
      accent: '#56b837',
      tag: 'Money',
      availability: 'available',
      billingNote: 'Send and receive money with community members.',
      plans: [
        {
          code: 'free',
          name: 'Wallet access',
          price: 'Free',
          description: 'Activate your wallet for member-to-member payments.'
        }
      ]
    }
  ];

  readonly hasStepupHistory = signal(false);

  ngOnInit(): void {
    if(this.route.snapshot.queryParamMap.get('profile')==='1')this.profileOpen.set(true);
    void this.loadConfiguredServicePrices();
    this.loadVumaPublicity();
    this.requestedServiceCode = this.route.snapshot.queryParamMap.get('service') ?? '';
    this.returnToCommunityOnClose =
      this.route.snapshot.queryParamMap.get('from') === 'community';
    this.communityServiceEntry.set(false);
    this.auth.getProfile().subscribe({
      next: (user) => {
        this.user.set(user);
        void fetch('/api/stepup-history/access', {headers:{Authorization:'Bearer '+(this.auth.getToken()||'')},cache:'no-store'})
          .then(r=>r.ok?r.json():null).then(result=>this.hasStepupHistory.set(result?.hasHistory===true)).catch(()=>this.hasStepupHistory.set(false));
        this.loadWalletBranding(user.id);
        this.profiles.load().subscribe();
        this.refreshWallet();
        this.communities.getMemberCommunity(String(user.id), this.route.snapshot.queryParamMap.get('communityId') ?? undefined).subscribe({ next: (community) => {
          this.memberCommunity.set(community);
          if (community) {
            this.communityChurchId.setValue(community.churchId);
            this.communityBranchId.setValue(community.branchId ?? '');
          }
          void this.loadConfiguredServicePrices();
        }, error: () => {
          this.memberCommunity.set(null);
          this.subscriptionError.set('The selected community is unavailable. Choose one of your registered communities.');
        } });
      },
      error: () => this.logout()
    });
    this.auth.getSubscriptions().subscribe({
      next: (subscriptions) => {
        this.subscriptions.set(subscriptions);
        this.subscriptionsLoaded = true;
        this.openRequestedService();
      }
    });
    this.communities.getActiveChurches().subscribe((churches) =>
      this.communityChurches.set(churches)
    );
    this.loadBusinessProfiles();
    this.loadPropertyListings();
    this.loadJobListings();
    this.airtimeData.getNetworks().subscribe((networks) => this.vasNetworks.set(networks));
    this.electricity.getElectricityProviders().subscribe((providers) =>
      this.vasProviders.set(providers)
    );
  }

  openBusinessCenter(service: BusinessService): void {
    this.bulkBusinessService.setValue(service);
    const available = this.businessesFor(service);
    this.bulkBusinessId.setValue(available[0]?.id ?? '');
    this.businessNotice.set('');
    this.businessCenterOpen.set(true);
  }

  toggleBusinessService(service: BusinessService): void {
    this.businessServicesSelected.update((services) =>
      services.includes(service)
        ? services.filter((item) => item !== service)
        : [...services, service]
    );
  }

  businessServiceSelected(service: BusinessService): boolean {
    return this.businessServicesSelected().includes(service);
  }

  businessesFor(service: BusinessService): BusinessProfile[] {
    return this.businessProfiles().filter(
      (business) => business.status === 'ACTIVE' && business.services.includes(service)
    );
  }

  registerBusiness(): void {
    this.businessNotice.set('');
    this.businesses.registerBusiness({
      businessName: this.businessName.value.trim(),
      registrationNumber: this.businessRegistration.value.trim() || undefined,
      telephone: this.businessTelephone.value.trim(),
      email: this.businessEmail.value.trim() || undefined,
      area: this.businessArea.value.trim(),
      description: this.businessDescription.value.trim(),
      services: this.businessServicesSelected()
    }).subscribe({
      next: (business) => {
        this.businessProfiles.update((items) => [business, ...items]);
        this.bulkBusinessId.setValue(business.id);
        this.businessName.setValue('');
        this.businessRegistration.setValue('');
        this.businessTelephone.setValue('');
        this.businessEmail.setValue('');
        this.businessArea.setValue('');
        this.businessDescription.setValue('');
        this.businessServicesSelected.set([]);
        this.businessNotice.set(`${business.businessName} is ready to trade.`);
      },
      error: ({ error }) =>
        this.businessNotice.set(error?.message ?? 'The business could not be registered.')
    });
  }

  publishBusinessRows(): void {
    const businessId = this.bulkBusinessId.value;
    const service = this.bulkBusinessService.value;
    const lines = this.bulkBusinessRows.value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (!businessId || !lines.length) {
      this.businessNotice.set('Choose a business and add at least one row.');
      return;
    }
    const records = lines.map((line) => this.parseBusinessRow(service, line));
    this.businesses.bulkPublish(businessId, service, records).subscribe({
      next: ({ created }) => {
        this.businessNotice.set(`${created} business record${created === 1 ? '' : 's'} published.`);
        this.bulkBusinessRows.setValue('');
        this.refreshBusinessService(service);
      },
      error: ({ error }) =>
        this.businessNotice.set(error?.message ?? 'The bulk records could not be published.')
    });
  }

  businessRowHelp(): string {
    const help: Record<BusinessService, string> = {
      BUY_SELL: 'Title | Description | Category | Condition | Price | Area',
      JOB_SEARCH: 'Job title | Description | Category | Employment type | Pay | Area',
      KEYTCHA_PROPERTIES:
        'Title | Description | RENT or SALE | Property type | Price | Area',
      CATCH_A_RIDE:
        'Vehicle | Registration | Seats | Destination | Departure time | Distance km'
    };
    return help[this.bulkBusinessService.value];
  }

  private parseBusinessRow(
    service: BusinessService,
    line: string
  ): Record<string, unknown> {
    const values = line.split('|').map((value) => value.trim());
    if (service === 'BUY_SELL') {
      return {
        title: values[0],
        description: values[1],
        category: values[2] || 'Other',
        condition: values[3] || 'NEW',
        price: Number(values[4]),
        area: values[5]
      };
    }
    if (service === 'JOB_SEARCH') {
      return {
        title: values[0],
        description: values[1],
        category: values[2] || 'Other',
        employmentType: values[3] || 'FULL_TIME',
        jobType: 'Business vacancy',
        paymentAmount: Number(values[4]) || undefined,
        paymentFrequency: 'MONTHLY',
        workMode: 'ON_SITE',
        area: values[5]
      };
    }
    if (service === 'KEYTCHA_PROPERTIES') {
      return {
        title: values[0],
        description: values[1],
        listingType: values[2] || 'RENT',
        propertyType: values[3] || 'HOUSE',
        price: Number(values[4]),
        area: values[5],
        bedrooms: 0,
        bathrooms: 0,
        parkingSpaces: 0
      };
    }
    return {
      vehicle: values[0],
      registrationNumber: values[1],
      seatsAvailable: Number(values[2]) || 1,
      destination: values[3],
      departureTime: values[4] || 'Available now',
      distanceKm: Number(values[5]) || 4
    };
  }

  private refreshBusinessService(service: BusinessService): void {
    if (service === 'BUY_SELL') this.applyMarketplaceFilters();
    if (service === 'JOB_SEARCH') this.applyJobFilters();
    if (service === 'KEYTCHA_PROPERTIES') this.applyPropertyFilters();
    if (service === 'CATCH_A_RIDE') this.loadAvailableLifts();
  }

  private loadBusinessProfiles(): void {
    this.businesses.getMyBusinesses().subscribe({
      next: (profiles) => this.businessProfiles.set(profiles),
      error: () => this.businessProfiles.set([])
    });
  }

  private openRequestedService(): void {
    if (!this.requestedServiceCode) {
      return;
    }
    const scopedCode = this.scopedShortcuts[this.requestedServiceCode];
    if (scopedCode) {
      if (!this.catalogueLoaded || !this.subscriptionsLoaded || !this.memberCommunity()) return;
      const config = this.memberCommunity()?.serviceConfiguration;
      if (!config?.serviceCodes.includes(scopedCode) || (scopedCode === 'wallet' &&
          (!config.walletFreeAccess || !this.services.some(s => s.code === 'wallet' && s.catalogueConfigured)))) {
        this.requestedServiceCode = '';
        this.subscriptionError.set('This service is not available in this community.');
        return;
      }
    }

    const service = this.services.find(
      (candidate) => candidate.code === this.requestedServiceCode
    );
    this.requestedServiceCode = '';

    if (service) {
      this.openService(service);
    } else {
      this.communityServiceEntry.set(false);
    }
  }

  private async loadConfiguredServicePrices(): Promise<void> {
    const request = ++this.catalogueRequest;
    this.catalogueLoaded = false;
    const fallback = Object.keys(memberCapabilities).map(code => ({code,name:this.services.find(s=>s.code===(memberCapabilities[code].native||code))?.name||code.replace(/-/g,' ')}));
    this.services.splice(0,this.services.length,...reconcileMemberCatalogue(this.services,fallback,false));
    try {
      const token = this.auth.getToken() || '';
      const selectedCommunity = new URLSearchParams(window.location.search).get('communityId') || this.memberCommunity()?.churchId || '';
      const response = await fetch('/api/service-pricing?member=true&communityId=' + encodeURIComponent(selectedCommunity), { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' });
      if (!response.ok) throw new Error('Pricing unavailable');
      const data = await response.json() as { services: Array<{ code: string; mode: string; amountCents: number }> };
      const training=await fetch('/api/trader-training/access',{headers:{Authorization:'Bearer '+token},cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null);
      const funeral = data.services.some(s => s.code === 'funeral-cover')
        ? await fetch('/api/funeral-cover/member?communityId=' + encodeURIComponent(selectedCommunity), {headers:{Authorization:'Bearer '+token},cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null)
        : null;
      if (request !== this.catalogueRequest) return;
      this.services.splice(0,this.services.length,...reconcileMemberCatalogue(this.services,data.services,true,{...programmeContext(training,this.memberCommunity()?.churchId),funeralReady:funeral?.plans?.length > 0,funeralLogo:funeral?.logoUrl}));
      // Native fetch does not schedule a render in the zoneless Angular client.
      this.catalogueLoaded = true;
      if (this.requestedServiceCode && this.scopedShortcuts[this.requestedServiceCode]) this.openRequestedService();
      this.changeDetector.markForCheck();
    } catch { if (request === this.catalogueRequest) this.subscriptionError.set('Service pricing could not be loaded. Please refresh.'); }
  }

  openService(service: Service): void {
    if (['community', 'community-membership'].includes(service.code)) {
      const communityId = this.memberCommunity()?.churchId;
      if (communityId) {
        void this.router.navigate(['/community'], { queryParams: { communityId } });
      }
      return;
    }
    if(service.code==='wholesale-ordering'){window.location.assign('/dashboard/wholesaler-orders?communityId='+encodeURIComponent(this.memberCommunity()?.churchId||''));return;}
    if(service.code==='funeral'){
      window.location.assign('/dashboard/funeral-application?communityId='+encodeURIComponent(this.memberCommunity()?.churchId||''));return;
    }
    if(['Payment setup required','Cycle Pay checkout','Wallet checkout'].includes(service.catalogueStatus||'')&&!this.isServiceActive(service)){
      window.location.assign('/payments/cycle?service='+encodeURIComponent(service.canonicalCode||service.code)+'&communityId='+encodeURIComponent(this.memberCommunity()?.churchId||''));return;
    }
    if(service.catalogueBlocked&&!(this.isServiceActive(service)&&['Pricing required','Payment setup required'].includes(service.catalogueStatus||''))){window.dispatchEvent(new CustomEvent('duranki-service-status',{detail:service}));return;}
    if(service.catalogueRoute&&this.isServiceActive(service)){
      const id=this.memberCommunity()?.churchId;
      window.location.assign(service.catalogueRoute+(id?'?communityId='+encodeURIComponent(id):''));return;
    }
    if (service.code === 'loans') {
      window.alert('Loans is enabled for this community, but loan applications, approvals and payouts are not yet connected.');
      return;
    }
    if (!this.isServiceActive(service) && !service.plans.length) {
      window.alert('This service price has not been configured yet. Please contact the platform administrator.');
      return;
    }
    if (service.code === 'build-up-balance' && this.isServiceActive(service)) {
      this.marketplaceOpen.set(true);
      this.applyMarketplaceFilters();
      this.loadMarketplaceConversations();
      return;
    }

    if (service.code === 'keycha-properties' && this.isServiceActive(service)) {
      this.propertyMarketplaceOpen.set(true);
      this.loadPropertyConversations();
      return;
    }


    if (service.code === 'job-search' && this.isServiceActive(service)) {
      this.jobsOpen.set(true);
      return;
    }

    if (service.code === 'kzncc' && this.isServiceActive(service)) {
      void this.router.navigate(['/kzncc']);
      return;
    }

    if (service.code === 'catch-a-ride' && this.isServiceActive(service)) {
      this.loadRideRequests();
      this.loadMyLiftOffer();
      if (!this.rideLocationReady()) {
        this.locateMemberForRides();
      } else {
        this.loadAvailableLifts();
      }
    }

    if (service.code === 'wallet' && this.isServiceActive(service)) {
      this.refreshWallet();
    }

    if (service.availability === 'coming-soon') {
      window.alert(`${service.name} subscription details are coming soon.`);
      return;
    }

    this.selectedService.set(service);
    this.selectedPlanCode.set(
      service.code === 'funeral'
        ? ''
        : service.code === 'vas-services' && this.subscriptionFor(service.code)
        ? 'airtime-data'
        : service.code === 'vuma-fibre' && this.subscriptionFor(service.code)
        ? 'buy-vuma-data'
        : service.plans[0]?.code ?? ''
    );
    this.funeralInkoloPlan.set('');
    this.africanBankFuneralSelected.set(false);
    if (service.code === 'community') {
      const community = this.memberCommunity();
      this.communityChurchId.setValue(community?.churchId ?? '');
      this.communityBranchId.setValue(community?.branchId ?? '');
      this.loadCommunityBranches();
    }
    this.subscriptionError.set('');
    this.termsAccepted.set(false);
    this.vumaSharingConsent.set(false);
    this.referralNotice.set('');
    this.vasPurchaseComplete.set('');
    this.vasAccount.setValue('');
    this.vasConfirmAccount.setValue('');
    this.vasAmount.setValue('');
    this.vasBuyingFor.setValue('MYSELF');
    this.vasRecipientName.setValue('');
    this.vasSaveBeneficiary.setValue(false);
    this.vasSelectedBeneficiary.setValue('');
    this.vumaDataPurchaseComplete.set('');
    this.vumaFibreAccount.setValue('');
    this.vumaMicroIspOpen.set(false);
    this.vumaMicroIspSubmitted.set('');
    this.vumaMicroIspArea.setValue('');
    this.vumaMicroIspSize.setValue('20ft standard unit');
    this.vumaMicroIspNotes.setValue('');
    this.selectedVumaDataBundle.setValue('vf-50gb');
    if (service.code === 'vas-services') {
      this.vasAccount.setValue(this.profiles.profile().telephoneNumber);
      this.vasConfirmAccount.setValue(this.profiles.profile().telephoneNumber);
      this.loadVasBeneficiaries();
      this.loadVasBundles();
    }
    if (service.code === 'vuma-fibre' && this.subscriptionFor(service.code)) {
      this.vumaFibreAccount.setValue(this.profiles.profile().telephoneNumber);
      const user = this.user();
      this.vumaMicroIspName.setValue(
        user ? `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() : ''
      );
      this.vumaMicroIspPhone.setValue(this.profiles.profile().telephoneNumber);
    }
    if (service.code === 'referral' && this.subscriptionFor('referral')) {
      this.loadReferrals();
    }
    this.bankConfirmationFile.set(null);
    this.idDocumentFile.set(null);
  }

  closeSubscription(): void {
    if (this.subscriptionLoading()) {
      return;
    }

    this.selectedService.set(null);
    this.selectedPlanCode.set('');
    this.funeralInkoloPlan.set('');
    this.africanBankFuneralSelected.set(false);
    this.communityBranches.set([]);
    this.subscriptionError.set('');
    this.termsAccepted.set(false);
    this.vumaSharingConsent.set(false);
    this.referralNotice.set('');
    this.vasPurchaseComplete.set('');
    this.vumaDataPurchaseComplete.set('');
    this.vasConfirmAccount.setValue('');
    this.vumaFibreAccount.setValue('');
    this.bankConfirmationFile.set(null);
    this.idDocumentFile.set(null);
    this.returnToCommunity();
  }

  confirmSubscription(): void {
    if (this.selectedPlanCode() === 'configured-monthly' && !(this.selectedService()?.code === 'community-membership' && this.user()?.communityMembershipAccess?.exempt === true)) {
      this.subscriptionError.set('Paid subscription collection is not connected yet. No payment or subscription has been recorded.');
      return;
    }
    if (this.selectedService()?.code === 'community-membership') {
      if (this.user()?.communityMembershipAccess?.exempt === true) {
        this.openService(this.selectedService()!);
        return;
      }
    }
    const service = this.selectedService();
    const planCode =
      service?.code === 'funeral'
        ? this.getFuneralSubscriptionPlanCode()
        : this.selectedPlanCode();

    if (!service || this.subscriptionLoading()) {
      return;
    }

    if (service.code === 'funeral' && !planCode) {
      this.subscriptionError.set(
        'Please select at least one funeral cover option to activate Funeral Cover.'
      );
      return;
    }

    if (service.code === 'community') {
      const churchId = this.communityChurchId.value;
      const branchId = this.communityBranchId.value;

      if (!churchId) {
        this.subscriptionError.set('Please select a church to activate My Community.');
        return;
      }
      if (this.communityBranches().length > 0 && !branchId) {
        this.subscriptionError.set(
          'Please select a church branch to activate My Community.'
        );
        return;
      }
    }

    if (service.code === 'vuma-fibre' && !this.vumaSharingConsent()) {
      this.subscriptionError.set(
        'Please consent to sharing your personal details with Vuma before submitting the fibre enquiry.'
      );
      return;
    }

    if (!planCode || !this.termsAccepted()) {
      return;
    }

    this.subscriptionLoading.set(true);
    this.subscriptionError.set('');
    const subscriptionRequest =
      service.code === 'community'
        ? this.communities
            .subscribeMemberToCommunity(
              String(this.user()?.id ?? ''),
              this.communityChurchId.value,
              this.communityBranchId.value || undefined
            )
            .pipe(
              switchMap((community) => {
                this.memberCommunity.set(community);
                return this.auth.subscribeToService(
                  service.code,
                  planCode,
                  this.termsAccepted()
                );
              })
            )
        : this.auth.subscribeToService(
            service.code,
            planCode,
            this.termsAccepted()
          );

    subscriptionRequest.subscribe({
      next: (subscription) => {
        this.subscriptions.update((subscriptions) => [
          subscription,
          ...subscriptions.filter(
            (current) => current.serviceCode !== subscription.serviceCode
          )
        ]);
        this.subscriptionLoading.set(false);
        this.closeSubscription();
        if (subscription.serviceCode === 'community') {
          void this.router.navigate(['/community'], { queryParams: { communityId: subscription.communityId || this.route.snapshot.queryParamMap.get('communityId') } });
        } else if (subscription.serviceCode === 'kzncc') {
          void this.router.navigate(['/kzncc']);
        }
      },
      error: (error) => {
        this.subscriptionLoading.set(false);
        this.subscriptionError.set(
          error.error?.message || 'We could not complete the subscription.'
        );
      }
    });
  }

  onCommunityChurchChange(): void {
    this.communityBranchId.setValue('');
    this.subscriptionError.set('');
    this.loadCommunityBranches();
  }

  communityHeading(): string {
    return this.communities.getCommunityHeading(this.memberCommunity());
  }

  serviceDisplayName(service: Service): string {
    return service.code === 'community' &&
      this.subscriptionFor('community') &&
      this.memberCommunity()
      ? this.communityHeading()
      : service.name;
  }

  isActiveFuneralView(service: Service): boolean {
    return service.code === 'funeral' && Boolean(this.subscriptionFor('funeral'));
  }

  activeFuneralPlans(): ServicePlan[] {
    const service = this.services.find(({ code }) => code === 'funeral');
    const planCode = this.subscriptionFor('funeral')?.planCode ?? '';
    if (!service || !planCode) return [];

    return service.plans.filter((plan) => {
      if (plan.code === 'african-bank') {
        return planCode.includes('african-bank');
      }
      return planCode === plan.code || planCode.startsWith(`${plan.code}-`);
    });
  }

  hasActiveAfricanBankFuneral(): boolean {
    return this.activeFuneralPlans().some(({ code }) => code === 'african-bank');
  }

  isActiveReferralView(service: Service): boolean {
    return service.code === 'referral' && Boolean(this.subscriptionFor('referral'));
  }

  isActiveWalletView(service: Service): boolean {
    return service.code === 'wallet' && Boolean(this.subscriptionFor('wallet'));
  }

  isActiveEduUView(service: Service): boolean {
    return service.code === 'eduu' && Boolean(this.subscriptionFor('eduu'));
  }

  isActiveVumaView(service: Service): boolean {
    return service.code === 'vuma-fibre' && Boolean(this.subscriptionFor('vuma-fibre'));
  }

  loadVumaPublicity(): void {
    try {
      this.vumaPublicity.set(
        JSON.parse(localStorage.getItem(this.vumaPublicityKey) || 'null') ??
          this.defaultVumaPublicity
      );
    } catch {
      this.vumaPublicity.set(this.defaultVumaPublicity);
    }
  }

  selectedVumaBundle(): VumaDataBundle | undefined {
    return this.vumaDataBundles().find(
      ({ code }) => code === this.selectedVumaDataBundle.value
    );
  }

  submitVumaMicroIspInterest(): void {
    const area = this.vumaMicroIspArea.value.trim();
    if (!area) {
      this.vumaMicroIspSubmitted.set('Enter the community or area for the Micro ISP opportunity.');
      return;
    }
    const payload = {
      name: this.vumaMicroIspName.value.trim(),
      cellphone: this.vumaMicroIspPhone.value.trim(),
      area,
      size: this.vumaMicroIspSize.value,
      notes: this.vumaMicroIspNotes.value.trim(),
      submittedAt: new Date().toISOString()
    };
    try {
      localStorage.setItem('inkolo_vuma_micro_isp_interest', JSON.stringify(payload));
    } catch {
      // Demo storage can be unavailable in some embedded browser modes.
    }
    this.vumaMicroIspSubmitted.set(
      `Micro ISP interest submitted for ${area}. Vuma will review the ${this.vumaMicroIspSize.value} opportunity.`
    );
  }

  hasServiceTerms(service: Service): boolean {
    return [
      'build-up-balance',
      'catch-a-ride',
      'funeral',
      'community',
      'vas-services',
      'keycha-properties',
      'referral',
      'job-search',
      'eduu',
      'wallet',
      'kzncc'
    ].includes(service.code);
  }

  serviceTermsTitle(service: Service): string {
    const titles: Record<string, string> = {
      'build-up-balance': 'Buy & Sell',
      'catch-a-ride': 'Catch a Lift',
      funeral: 'Funeral Services',
      community: 'My Community Church',
      'vas-services': 'VAS Services',
      'keycha-properties': 'Keytcha Properties',
      referral: 'Referral Service',
      'job-search': 'Job Search',
      eduu: 'EduU Service',
      wallet: 'Wallet',
      kzncc: 'KZNCC Service'
    };
    return titles[service.code] ?? service.name;
  }

  serviceTermsSlug(service: Service): string {
    const slugs: Record<string, string> = {
      'build-up-balance': 'buy-sell-terms',
      'catch-a-ride': 'catch-a-ride-terms',
      funeral: 'funeral-services-terms',
      community: 'my-community-terms',
      'vas-services': 'vas-services-terms',
      'keycha-properties': 'keytcha-properties-terms',
      referral: 'referral-service-terms',
      'job-search': 'job-search-terms',
      eduu: 'eduu-service-terms',
      wallet: 'wallet-terms',
      kzncc: 'kzncc-service-terms'
    };
    return slugs[service.code] ?? '';
  }

  serviceTermsUrl(service: Service): SafeResourceUrl {
    return this.sanitizer.bypassSecurityTrustResourceUrl(
      `/${this.serviceTermsSlug(service)}.html`
    );
  }

  submitReferral(): void {
    const firstName = this.referralFirstName.value.trim();
    const lastName = this.referralLastName.value.trim();
    const telephone = this.normalizeTelephone(this.referralTelephone.value);
    if (!firstName || !lastName || !/^0\d{9}$/.test(telephone)) {
      this.referralNotice.set('Enter the person’s name, surname and valid cellphone number.');
      return;
    }
    if (telephone === this.currentTelephoneNumber()) {
      this.referralNotice.set('You cannot refer your own member profile.');
      return;
    }

    const currentName = `${this.user()?.firstName ?? ''} ${this.user()?.lastName ?? ''}`.trim();
    this.referrals.createReferral({
      referrerName: currentName,
      referrerPhone: this.currentTelephoneNumber(),
      referredName: `${firstName} ${lastName}`,
      referredPhone: telephone
    }).subscribe(() => {
      this.referralFirstName.setValue('');
      this.referralLastName.setValue('');
      this.referralTelephone.setValue('');
      this.referralNotice.set(
        `${firstName} ${lastName} must acknowledge the referral from their own Referral window.`
      );
      this.loadReferrals();
    });
  }

  acknowledgeReferral(referral: MemberReferral, accepted: boolean): void {
    this.referrals.acknowledgeReferral(referral.id, accepted).subscribe(() => {
      this.referralNotice.set(
        accepted
          ? `You acknowledged that ${referral.referrerName} referred you.`
          : 'The referral was declined.'
      );
      this.loadReferrals();
    });
  }

  private loadReferrals(): void {
    const telephone = this.currentTelephoneNumber();
    this.referrals.getOutgoing(telephone).subscribe((items) =>
      this.referralOutgoing.set(items)
    );
    this.referrals.getIncoming(telephone).subscribe((items) =>
      this.referralIncoming.set(items)
    );
  }

  private currentTelephoneNumber(): string {
    const profilePhone = this.normalizeTelephone(this.profiles.profile().telephoneNumber);
    if (profilePhone) return profilePhone;
    const demoPhones: Record<number, string> = {
      1: '0712345678',
      2: '0725550184',
      3: '0736614209',
      4: '0789441132',
      5: '0741002003',
      6: '0763004005',
      7: '0795006007',
      8: '0817008009'
    };
    return demoPhones[this.user()?.id ?? 0] ?? '';
  }

  private normalizeTelephone(value: string): string {
    const digits = value.replace(/\D/g, '');
    return digits.startsWith('27') && digits.length === 11
      ? `0${digits.slice(2)}`
      : digits;
  }

  private loadCommunityBranches(): void {
    const churchId = this.communityChurchId.value;
    if (!churchId) {
      this.communityBranches.set([]);
      return;
    }
    this.communities.getBranchesByChurch(churchId).subscribe((branches) =>
      this.communityBranches.set(branches)
    );
  }

  selectFuneralPlan(planCode: string): void {
    this.subscriptionError.set('');

    if (planCode === 'african-bank') {
      this.africanBankFuneralSelected.update((selected) => !selected);
      return;
    }

    if (planCode === 'single' || planCode === 'family') {
      this.funeralInkoloPlan.set(planCode);
    }
  }

  isFuneralPlanSelected(planCode: string): boolean {
    return planCode === 'african-bank'
      ? this.africanBankFuneralSelected()
      : this.funeralInkoloPlan() === planCode;
  }

  private getFuneralSubscriptionPlanCode(): string {
    const inkoloPlan = this.funeralInkoloPlan();
    const hasAfricanBank = this.africanBankFuneralSelected();

    if (inkoloPlan && hasAfricanBank) {
      return `${inkoloPlan}-african-bank`;
    }

    return inkoloPlan || (hasAfricanBank ? 'african-bank' : '');
  }

  selectApplicationFile(
    type: 'bank' | 'id',
    event: Event
  ): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    if (type === 'bank') {
      this.bankConfirmationFile.set(file);
    } else {
      this.idDocumentFile.set(file);
    }
  }

  submitStepUpApplication(): void {
    const bankConfirmation = this.bankConfirmationFile();
    const idDocument = this.idDocumentFile();

    if (!bankConfirmation || !idDocument || this.subscriptionLoading()) {
      return;
    }

    this.subscriptionLoading.set(true);
    this.subscriptionError.set('');
    this.auth.applyForStepUpBoost(bankConfirmation, idDocument).subscribe({
      next: () => {
        this.stepUpApplicationStatus.set('submitted');
        this.subscriptionLoading.set(false);
        this.closeSubscription();
      },
      error: (error) => {
        this.subscriptionLoading.set(false);
        this.subscriptionError.set(
          error.error?.message || 'We could not submit your application.'
        );
      }
    });
  }

  subscriptionFor(serviceCode: string): ServiceSubscription | undefined {
    const member=this.memberCommunity(),code=canonicalMemberCode(serviceCode);
    const matches=this.subscriptions().filter(s=>canonicalMemberCode(s.serviceCode)===code &&
      (!s.communityId || s.communityId===member?.churchId || s.communityId===member?.serviceConfiguration?.id));
    return matches.find(s=>s.status==='active') || matches.find(s=>s.status==='pending');
  }

  subscriptionPrice(service: Service): string {
    const subscription = this.subscriptionFor(service.code);

    if (!subscription) {
      return '';
    }

    const plan = service.plans.find(
      (candidate) => candidate.code === subscription.planCode
    );

    return plan?.price ?? (
      subscription.amountCents === 0
        ? 'Free'
        : `R${(subscription.amountCents / 100).toFixed(2)}`
      );
  }

  monthlySubscriptionTotal(): string {
    const totalCents = this.subscriptions()
      .filter((subscription) => subscription.status === 'active' || (subscription.provider==='funeral'&&subscription.status==='pending'))
      .reduce((total, subscription) => total + subscription.amountCents, 0);

    return `R${(totalCents / 100).toFixed(2)} p/m`;
  }

  walletMoneyReceived(): number {
    return this.walletTransactions()
      .filter(({ amount }) => amount > 0)
      .reduce((total, { amount }) => total + amount, 0);
  }

  walletMoneySpent(): number {
    return Math.abs(
      this.walletTransactions()
        .filter(({ amount }) => amount < 0)
        .reduce((total, { amount }) => total + amount, 0)
    );
  }

  upcomingWalletSpending(): UpcomingWalletSpending[] {
    return this.subscriptions()
      .filter(
        (subscription) =>
          subscription.status === 'active' && subscription.amountCents > 0
      )
      .map((subscription) => {
        const service = this.services.find(
          ({ code }) => code === subscription.serviceCode
        );
        const plan = service?.plans.find(
          ({ code }) => code === subscription.planCode
        );

        return {
          serviceCode: subscription.serviceCode,
          serviceName: service?.name ?? subscription.serviceCode,
          planName: plan?.name ?? subscription.planCode,
          amount: subscription.amountCents / 100
        };
      });
  }

  upcomingWalletSpendingTotal(): number {
    return this.upcomingWalletSpending().reduce(
      (total, spending) => total + spending.amount,
      0
    );
  }

  nextSubscriptionCollectionDate(): string {
    const nextCollection = new Date();
    nextCollection.setMonth(nextCollection.getMonth() + 1, 1);

    return new Intl.DateTimeFormat('en-ZA', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(nextCollection);
  }

  isServiceActive(service: Service): boolean {
    if(service.code==='community'&&this.memberCommunity()?.churchId)return true;
    if(service.code==='funeral'&&this.subscriptionFor('funeral')?.status==='pending')return false;
    if (service.application) {
      return this.stepUpApplicationStatus() === 'submitted';
    }

    return Boolean(this.subscriptionFor(service.code));
  }

  readonly failedServiceImages = signal<string[]>([]);

  serviceLogo(service: Service): string {
    const member = this.memberCommunity();
    const logo = this.communityChurches().find(c => c.id === member?.churchId || c.id === member?.serviceConfiguration?.id)?.branding?.logoUrl;
    return [service.image, logo, '/duranki-up-logo.png'].find(url => url && !this.failedServiceImages().includes(url)) || '';
  }

  serviceLogoFailed(event: Event): void {
    const url = (event.target as HTMLImageElement).getAttribute('src');
    if (url && !this.failedServiceImages().includes(url)) this.failedServiceImages.update(urls => [...urls, url]);
  }

  subscribedServices(): Service[] {
    return scopedMemberCatalogue(this.services,this.memberCommunity()?.serviceConfiguration,true)
      .filter((service) => this.isServiceActive(service))
      .sort((first, second) => {
        if (first.code === 'wallet') return -1;
        if (second.code === 'wallet') return 1;
        return 0;
      });
  }

  isActiveCatchRideView(service: Service): boolean {
    return (
      service.code === 'catch-a-ride' &&
      Boolean(this.subscriptionFor('catch-a-ride'))
    );
  }

  setRideMode(mode: 'catch' | 'give'): void {
    this.rideMode.set(mode);
    this.rideNotice.set('');
    if (!this.rideLocationReady()) this.locateMemberForRides();
    if (mode === 'give') this.loadMyLiftOffer();
  }

  publishMyLift(): void {
    if (!this.rideLocationReady()) {
      this.rideNotice.set('Allow location access before making your lift visible.');
      this.locateMemberForRides();
      return;
    }
    this.catchARide.publishLiftOffer({
      latitude: this.rideLatitude(),
      longitude: this.rideLongitude(),
      vehicle: this.liftVehicle.value.trim(),
      registrationNumber: this.liftRegistration.value.trim(),
      seatsAvailable: Number(this.liftSeats.value),
      destination: this.liftDestination.value.trim(),
      departureTime: this.liftDeparture.value.trim(),
      businessProfileId: this.liftBusinessId.value || undefined
    }).subscribe({
      next: (offer) => {
        this.myLiftOffer.set(offer);
        this.rideNotice.set('Your location is active. Members nearby can now ask for a lift.');
        this.loadAvailableLifts();
      },
      error: ({ error }) =>
        this.rideNotice.set(error?.message ?? 'Your lift could not be activated.')
    });
  }

  deactivateMyLift(): void {
    this.catchARide.updateLiftAvailability(false).subscribe({
      next: (offer) => {
        this.myLiftOffer.set(offer);
        this.rideNotice.set('Your lift is no longer visible on the map.');
        this.loadAvailableLifts();
      },
      error: ({ error }) =>
        this.rideNotice.set(error?.message ?? 'Your lift could not be switched off.')
    });
  }

  locateMemberForRides(): void {
    this.rideLocationLoading.set(true);
    this.rideLocationError.set('');
    this.rideNotice.set('');

    if (!navigator.geolocation) {
      this.useRideLocationFallback();
      return;
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        this.rideLatitude.set(coords.latitude);
        this.rideLongitude.set(coords.longitude);
        this.updateRideMap(coords.latitude, coords.longitude);
        this.rideLocationReady.set(true);
        this.rideLocationLoading.set(false);
        this.loadAvailableLifts();
      },
      () => {
        this.rideLocationError.set(
          'Location permission was not granted. A general community location is shown until you enable precise location.'
        );
        this.useRideLocationFallback();
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000
      }
    );
  }

  selectLift(lift: AvailableLift): void {
    this.selectedLift.set(lift);
    this.rideNotice.set('');
  }

  cancelLiftSelection(): void {
    this.selectedLift.set(null);
    this.rideNotice.set('');
  }

  requestSelectedLift(): void {
    const lift = this.selectedLift();
    if (!lift || !this.rideLocationReady()) {
      this.rideNotice.set('Share your location and choose a driver first.');
      return;
    }

    this.catchARide
      .requestLift(lift.id, {
        latitude: this.rideLatitude(),
        longitude: this.rideLongitude(),
        pickupLabel: 'Current location shared through Catch a Lift'
      })
      .subscribe({
        next: (request) => {
          this.outgoingRideRequests.update((requests) => [request, ...requests]);
          this.selectedLift.set(null);
          this.rideNotice.set(
            `${lift.driverName} has been notified with your details and pickup location.`
          );
        },
        error: ({ error }) =>
          this.rideNotice.set(error?.message ?? 'The lift request could not be sent.')
      });
  }

  cancelRideRequest(request: RideRequest): void {
    this.catchARide.updateRequest(request.id, 'CANCELLED').subscribe({
      next: (updated) => this.replaceRideRequest(updated),
      error: ({ error }) =>
        this.rideNotice.set(error?.message ?? 'The request could not be cancelled.')
    });
  }

  respondToRideRequest(
    request: RideRequest,
    accepted: boolean
  ): void {
    this.catchARide
      .updateRequest(request.id, accepted ? 'ACCEPTED' : 'DECLINED')
      .subscribe({
        next: (updated) => {
          this.replaceRideRequest(updated);
          this.rideNotice.set(
            accepted
              ? `${request.passengerName} has received your “On my way” message.`
              : 'The passenger has been notified that the request was declined.'
          );
        },
        error: ({ error }) =>
          this.rideNotice.set(error?.message ?? 'The request could not be updated.')
      });
  }

  rideMarkerStyle(lift: AvailableLift): Record<string, string> {
    const radiusPercent = Math.min(lift.distanceKm / 10, 1) * 42;
    const radians = (lift.directionDegrees * Math.PI) / 180;
    return {
      left: `${50 + Math.sin(radians) * radiusPercent}%`,
      top: `${50 - Math.cos(radians) * radiusPercent}%`
    };
  }

  private useRideLocationFallback(): void {
    this.rideLatitude.set(-29.8587);
    this.rideLongitude.set(31.0218);
    this.updateRideMap(-29.8587, 31.0218);
    this.rideLocationReady.set(true);
    this.rideLocationLoading.set(false);
    this.loadAvailableLifts();
  }

  private loadAvailableLifts(): void {
    this.catchARide
      .getAvailableLifts()
      .subscribe((lifts) => this.availableLifts.set(lifts));
  }

  private loadRideRequests(): void {
    this.catchARide.getMyRequests().subscribe(({ outgoing, incoming }) => {
      this.outgoingRideRequests.set(outgoing);
      this.incomingRideRequests.set(incoming);
    });
  }

  private loadMyLiftOffer(): void {
    this.catchARide.getMyLiftOffer().subscribe((offer) => {
      this.myLiftOffer.set(offer);
      if (!offer) return;
      this.liftVehicle.setValue(offer.vehicle);
      this.liftRegistration.setValue(offer.registrationNumber);
      this.liftSeats.setValue(String(offer.seatsAvailable));
      this.liftDestination.setValue(offer.destination);
      this.liftDeparture.setValue(offer.departureTime);
      this.liftBusinessId.setValue(offer.businessProfileId ?? '');
    });
  }

  private replaceRideRequest(updated: RideRequest): void {
    const replace = (requests: RideRequest[]) =>
      requests.map((request) => (request.id === updated.id ? updated : request));
    this.outgoingRideRequests.update(replace);
    this.incomingRideRequests.update(replace);
  }

  private updateRideMap(latitude: number, longitude: number): void {
    const latitudeRadius = 0.09;
    const longitudeRadius = 0.105;
    const bbox = [
      longitude - longitudeRadius,
      latitude - latitudeRadius,
      longitude + longitudeRadius,
      latitude + latitudeRadius
    ].join(',');
    const mapUrl =
      `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}` +
      `&layer=mapnik&marker=${encodeURIComponent(`${latitude},${longitude}`)}`;

    this.rideMapEmbedUrl.set(
      this.sanitizer.bypassSecurityTrustResourceUrl(mapUrl)
    );
  }

  availableServices(): Service[] {
    try {
      const configuration=this.memberCommunity()?.serviceConfiguration ?? null;
      return scopedMemberCatalogue(this.services,configuration,true).filter(service=>!this.isServiceActive(service)
        && !(service.code==='funeral'&&this.subscriptionFor('funeral')?.status==='pending')
        && !(service.code==='community-membership'&&this.user()?.communityMembershipAccess?.exempt===true));
    } catch {return [];}
  }

  toggleWalletCard(): void {
    this.walletOpen.update((open) => !open);
  }

  openWalletBranding(): void {
    this.walletBrandNotice.set('');
    this.walletBrandingOpen.set(true);
  }

  closeWalletBranding(): void {
    this.walletBrandingOpen.set(false);
  }

  chooseFootballTeam(team: {
    name: string;
    badge: string;
    color: string;
  }): void {
    this.walletBrandTeam.set(team.name);
    this.walletBrandColor.set(team.color);
    this.walletBrandLogo.set(this.createTeamBadge(team.badge, team.color));
  }

  uploadWalletLogo(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    this.walletBrandNotice.set('');
    if (!file || !file.type.startsWith('image/')) {
      this.walletBrandNotice.set('Please choose a PNG, JPEG or WebP image.');
      return;
    }
    if (file.size > 8_000_000) {
      this.walletBrandNotice.set('Please choose a wallet logo smaller than 8 MB.');
      input.value = '';
      return;
    }

    this.resizeWalletLogo(file)
      .then((logo) => {
        this.walletBrandLogo.set(logo);
        this.walletBrandTeam.set(file.name.replace(/\.[^.]+$/, '') || 'My wallet logo');
        this.walletOpen.set(false);
        this.walletBrandNotice.set('Logo ready. Select Save wallet logo to keep it.');
      })
      .catch(() => {
        this.walletBrandNotice.set('This image could not be loaded. Please try another image.');
      });
  }

  saveWalletBranding(): void {
    const userId = this.user()?.id;
    if (!userId || !this.walletBrandLogo()) return;

    try {
      localStorage.setItem(
        `inkolo_wallet_brand_${userId}`,
        JSON.stringify({
          team: this.walletBrandTeam(),
          logo: this.walletBrandLogo(),
          color: this.walletBrandColor()
        })
      );
      this.walletOpen.set(false);
      this.walletBrandNotice.set('');
      this.walletBrandingOpen.set(false);
    } catch {
      this.walletBrandNotice.set(
        'The logo could not be saved in this browser. Please choose a smaller image.'
      );
    }
  }

  clearWalletBranding(): void {
    const userId = this.user()?.id;
    this.walletBrandTeam.set('');
    this.walletBrandLogo.set('');
    this.walletBrandColor.set('#087ce8');
    if (userId) {
      localStorage.removeItem(`inkolo_wallet_brand_${userId}`);
    }
    this.walletBrandNotice.set('The Duranki logo has been restored.');
  }

  createTeamBadge(badge: string, color: string): string {
    const safeBadge = badge.replace(/[^A-Za-z0-9]/g, '').slice(0, 4);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><path fill="${color}" stroke="white" stroke-width="7" d="M60 5 108 24v34c0 28-19 49-48 57C31 107 12 86 12 58V24Z"/><circle cx="60" cy="55" r="30" fill="white" fill-opacity=".16"/><text x="60" y="65" text-anchor="middle" font-family="Arial,sans-serif" font-size="29" font-weight="800" fill="white">${safeBadge}</text></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  private resizeWalletLogo(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => {
        const image = new Image();
        image.onerror = () => reject(new Error('Invalid wallet logo'));
        image.onload = () => {
          const maximumSize = 360;
          const scale = Math.min(1, maximumSize / Math.max(image.width, image.height));
          const width = Math.max(1, Math.round(image.width * scale));
          const height = Math.max(1, Math.round(image.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const context = canvas.getContext('2d');
          if (!context) {
            reject(new Error('Canvas is unavailable'));
            return;
          }
          context.clearRect(0, 0, width, height);
          context.drawImage(image, 0, 0, width, height);
          resolve(canvas.toDataURL('image/webp', 0.88));
        };
        image.src = String(reader.result ?? '');
      };
      reader.readAsDataURL(file);
    });
  }

  private loadWalletBranding(userId: number): void {
    try {
      const saved = JSON.parse(
        localStorage.getItem(`inkolo_wallet_brand_${userId}`) ?? 'null'
      );
      if (!saved) return;
      this.walletBrandTeam.set(String(saved.team ?? ''));
      this.walletBrandLogo.set(String(saved.logo ?? ''));
      this.walletBrandColor.set(String(saved.color ?? '#087ce8'));
    } catch {
      localStorage.removeItem(`inkolo_wallet_brand_${userId}`);
    }
  }

  private refreshWallet(): void {
    const userId = this.user()?.id;
    if (!userId) return;

    this.walletLoadNotice.set('');
    this.walletService.getMemberWallet(String(userId)).subscribe({
      next: (wallet) => {
        this.walletBalance.set(wallet.availableBalance);
        this.walletTransactions.set(
          wallet.transactions.map((transaction) => ({
            description: transaction.description,
            date: new Intl.DateTimeFormat('en-ZA', {
              day: 'numeric',
              month: 'short',
              year: 'numeric'
            }).format(new Date(transaction.createdAt)),
            amount:
              transaction.direction === 'OUT'
                ? -transaction.amount
                : transaction.amount
          }))
        );
      },
      error: (error) => {
        this.walletBalance.set(0);
        this.walletTransactions.set([]);
        this.walletLoadNotice.set(error.status === 404 ? 'Your wallet has not been activated.' : 'Your wallet balance is unavailable. Please refresh.');
      }
    });
  }

  openWalletAction(action: WalletAction): void {
    this.walletAction.set(action);
    this.walletAmount.setValue('');
    this.walletActionNotice.set('');
    this.walletOperatorTarget.setValue('');
    this.walletOperatorProvider.setValue('Vodacom');
    this.walletOperatorProduct.setValue(this.walletActionTitle(action));
    this.walletRecipientTelephone.setValue('');
    this.walletTransferReference.setValue('');
    if (action === 'cashout') {
      this.africanBankAccountHolder.setValue(
        `${this.user()?.firstName ?? ''} ${this.user()?.lastName ?? ''}`.trim()
      );
    }
  }

  closeWalletAction(): void {
    if (this.walletActionLoading()) return;
    this.walletAction.set(null);
    this.walletActionNotice.set('');
  }

  submitWalletAction(): void {
    const action = this.walletAction();
    const amount = Number(this.walletAmount.value);
    if (!action || !Number.isFinite(amount) || amount < 10) {
      this.walletActionNotice.set('Enter an amount of at least 10 Izaka.');
      return;
    }

    if (action === 'cashout') {
      const accountHolder = this.africanBankAccountHolder.value.trim();
      const accountNumber = this.africanBankAccountNumber.value.replace(/\s/g, '');
      if (!accountHolder || !/^\d{9,11}$/.test(accountNumber)) {
        this.walletActionNotice.set(
          'Enter the account holder and a valid 9 to 11 digit African Bank account number.'
        );
        return;
      }
      if (amount > this.walletBalance()) {
        this.walletActionNotice.set('Your wallet does not have enough Izaka for this cash out.');
        return;
      }

      this.walletActionLoading.set(true);
      this.walletService.cashOutToAfricanBank({
        memberId: this.currentUserId(),
        amount,
        accountHolder,
        accountNumber,
        accountType: this.africanBankAccountType.value,
        branchCode: '430000'
      }).subscribe((result) => {
        this.walletActionLoading.set(false);
        if (!result.successful) {
          this.walletActionNotice.set(result.message);
          return;
        }
        this.walletBalance.update((balance) => balance - amount);
        this.walletTransactions.update((transactions) => [
          {
            description: `Cash out to African Bank •${accountNumber.slice(-4)}`,
            date: 'Today',
            amount: -amount
          },
          ...transactions
        ]);
        this.walletActionNotice.set(
          `Cash out submitted. Reference ${result.reference}.`
        );
      });
      return;
    }

    if (action === 'transfer') {
      const recipientTelephoneNumber = this.walletRecipientTelephone.value.trim();
      const senderTelephoneNumber = this.profiles.profile().telephoneNumber.trim();
      if (!/^(?:0|\+?27)\d{9}$/.test(recipientTelephoneNumber.replace(/\s/g, ''))) {
        this.walletActionNotice.set('Enter a valid registered member cellphone number.');
        return;
      }
      if (amount > this.walletBalance()) {
        this.walletActionNotice.set('Your wallet does not have enough Izaka for this transfer.');
        return;
      }

      this.walletActionLoading.set(true);
      this.walletService.transferMemberToMember({
        senderMemberId: this.currentUserId(),
        senderTelephoneNumber,
        recipientTelephoneNumber,
        amount,
        paymentReference: this.walletTransferReference.value.trim()
      }).subscribe((result) => {
        this.walletActionLoading.set(false);
        if (!result.successful) {
          this.walletActionNotice.set(result.message);
          return;
        }
        this.walletBalance.update((balance) => balance - amount);
        this.walletTransactions.update((transactions) => [
          {
            description: `Transfer to ${result.recipientName ?? 'member'}`,
            date: 'Today',
            amount: -amount
          },
          ...transactions
        ]);
        this.walletActionNotice.set(
          `Transfer to ${result.recipientName} completed. Reference ${result.reference}.`
        );
      });
      return;
    }

    window.location.assign('/payments/cycle?purpose=wallet-top-up&communityId='+encodeURIComponent(this.memberCommunity()?.churchId||''));
  }

  closeMarketplace(): void {
    this.marketplaceOpen.set(false);
    this.listingFormOpen.set(false);
    this.selectedMarketplaceListing.set(null);
    this.marketplaceConversation.set(null);
    this.marketplaceMessages.set([]);
    this.marketplacePaymentRequests.set([]);
    this.marketplaceNotice.set('');
    this.returnToCommunity();
  }

  selectListingImage(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file || !file.type.startsWith('image/')) {
      return;
    }

    const reader = new FileReader();
    reader.addEventListener('load', () => {
      this.listingImage.set(String(reader.result ?? ''));
    });
    reader.readAsDataURL(file);
  }

  addMarketplaceListing(): void {
    const user = this.user();
    const title = this.listingTitle.value.trim();
    const description = this.listingDescription.value.trim();
    const price = Number(this.listingPrice.value);
    const image = this.listingImage();

    if (!user || !title || !description || !image || !Number.isFinite(price) || price <= 0) {
      window.alert('Add a picture, title, description and valid price.');
      return;
    }

    this.buySell.createBuySellListing({
      title,
      description,
      category: this.listingCategory.value,
      condition: this.listingCondition.value,
      price,
      area: this.listingArea.value.trim() || 'Community area',
      images: [image],
      sellerUserId: String(user.id),
      sellerName: `${user.firstName} ${user.lastName}`,
      sellerCommunityName:
        this.communityHeading() === 'My Community' ? undefined : this.communityHeading(),
      sellerRating: 5,
      businessProfileId: this.listingBusinessId.value || undefined,
      businessName: this.businessProfiles().find(
        ({ id }) => id === this.listingBusinessId.value
      )?.businessName,
      status: 'AVAILABLE'
    }).subscribe(() => this.applyMarketplaceFilters());
    this.listingTitle.setValue('');
    this.listingDescription.setValue('');
    this.listingPrice.setValue('');
    this.listingImage.set('');
    this.listingArea.setValue('');
    this.listingCategory.setValue('Other');
    this.listingCondition.setValue('SECOND_HAND');
    this.listingFormOpen.set(false);
  }

  applyMarketplaceFilters(): void {
    const request = ++this.marketplaceRequest;
    this.marketplaceListState.set('loading');
    this.marketplaceListings.set([]);
    const filters = {
      query: this.marketplaceSearch.value,
      area: this.marketplaceArea.value,
      category: this.marketplaceCategory.value,
      condition: this.marketplaceCondition.value as BuySellCondition | '',
      minPrice: Number(this.marketplaceMinPrice.value) || undefined,
      maxPrice: Number(this.marketplaceMaxPrice.value) || undefined,
      community: this.marketplaceCommunity.value,
      minimumRating: Number(this.marketplaceRating.value) || undefined,
      status: this.marketplaceStatus.value as
        | 'AVAILABLE'
        | 'RESERVED'
        | 'SOLD'
        | ''
    };
    const filtered = Boolean(filters.query || filters.area || filters.category || filters.condition ||
      filters.minPrice || filters.maxPrice || filters.community || filters.minimumRating || filters.status !== 'AVAILABLE');
    this.buySell.searchBuySellListings(filters).subscribe({
      next: listings => {
        if (request !== this.marketplaceRequest) return;
        this.marketplaceListings.set(listings);
        this.marketplaceListState.set(filtered ? 'filtered' : 'ready');
      },
      error: () => { if (request === this.marketplaceRequest) this.marketplaceListState.set('error'); }
    });
  }

  clearMarketplaceFilters(): void {
    [
      this.marketplaceSearch,
      this.marketplaceArea,
      this.marketplaceCategory,
      this.marketplaceCondition,
      this.marketplaceMinPrice,
      this.marketplaceMaxPrice,
      this.marketplaceCommunity,
      this.marketplaceRating
    ].forEach((control) => control.setValue(''));
    this.marketplaceStatus.setValue('AVAILABLE');
    this.applyMarketplaceFilters();
  }

  viewMarketplaceListing(listing: BuySellListing): void {
    this.selectedMarketplaceListing.set(listing);
    this.marketplaceConversation.set(null);
    this.marketplaceNotice.set('');
  }

  startMarketplaceChat(listing: BuySellListing): void {
    const currentUserId = String(this.user()?.id ?? '');
    if (!currentUserId) {
      return;
    }
    const buyerUserId =
      currentUserId === listing.sellerUserId ? 'demo-buyer' : currentUserId;
    this.buySellChats
      .startChatForListing(listing.id, buyerUserId, listing.sellerUserId)
      .subscribe({
        next: (conversation) => {
          this.selectedMarketplaceListing.set(listing);
          this.marketplaceConversation.set(conversation);
          this.marketplaceNotice.set(`Chat with ${listing.sellerName} is ready.`);
          this.loadMarketplaceConversations();
          this.refreshMarketplaceChat();
        },
        error: (error) => {
          this.marketplaceNotice.set(
            error.error?.message ?? 'The seller chat could not be opened.'
          );
        }
      });
  }

  sendMarketplaceMessage(): void {
    const conversation = this.marketplaceConversation();
    const text = this.marketplaceChatText.value.trim();
    const userId = String(this.user()?.id ?? '');
    if (!conversation || !text || !userId) {
      return;
    }
    this.buySellChats.sendBuySellChatMessage(conversation.id, {
      senderUserId: userId,
      messageType: 'TEXT',
      messageText: text
    }).subscribe({
      next: () => {
        this.marketplaceChatText.setValue('');
        this.marketplaceNotice.set('Message sent.');
        this.refreshMarketplaceChat();
      },
      error: (error) => {
        this.marketplaceNotice.set(
          error.error?.message ?? 'Your message could not be sent.'
        );
      }
    });
  }

  sendMarketplacePaymentRequest(): void {
    const conversation = this.marketplaceConversation();
    const listing = this.selectedMarketplaceListing();
    const userId = String(this.user()?.id ?? '');
    const amount = Number(this.marketplaceRequestAmount.value);
    if (
      !conversation ||
      !listing ||
      userId !== listing.sellerUserId ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      this.marketplaceNotice.set('Enter a valid payment request amount.');
      return;
    }
    this.buySellPayments.sendPaymentRequest(conversation.id, {
      listingId: listing.id,
      requestedByUserId: listing.sellerUserId,
      requestedFromUserId: conversation.buyerUserId,
      requestedAmount: amount,
      description: `Payment request for ${listing.title}`
    }).subscribe(() => {
      this.marketplaceRequestAmount.setValue('');
      this.marketplaceNotice.set('Payment request sent in this chat.');
      this.refreshMarketplaceChat();
    });
  }

  payMarketplaceRequest(request: BuySellPaymentRequest): void {
    const userId = String(this.user()?.id ?? '');
    if (!this.subscriptionFor('wallet')) {
      this.marketplaceNotice.set('Activate My Wallet before paying a seller.');
      return;
    }
    this.buySellPayments.payBuySellPaymentRequest(request.id, userId).subscribe({
      next: (transaction) => {
        this.walletBalance.update((balance) => balance - transaction.amount);
        this.walletTransactions.update((transactions) => [
          {
            description: transaction.reference,
            date: 'Today',
            amount: -transaction.amount
          },
          ...transactions
        ]);
        this.buySell.updateListingStatus(request.listingId, 'SOLD').subscribe();
        this.marketplaceNotice.set(
          `Payment of R${transaction.amount.toFixed(2)} completed from your wallet.`
        );
        this.refreshMarketplaceChat();
        this.applyMarketplaceFilters();
      },
      error: (error) => this.marketplaceNotice.set(error.message)
    });
  }

  declineMarketplaceRequest(request: BuySellPaymentRequest): void {
    this.buySellPayments
      .declinePaymentRequest(request.id, String(this.user()?.id ?? ''))
      .subscribe((declined) => {
        this.marketplaceNotice.set(
          declined ? 'Payment request declined.' : 'This request cannot be declined.'
        );
        this.refreshMarketplaceChat();
      });
  }

  isMarketplaceSeller(): boolean {
    return (
      this.selectedMarketplaceListing()?.sellerUserId ===
      String(this.user()?.id ?? '')
    );
  }

  currentUserId(): string {
    return String(this.user()?.id ?? '');
  }

  openMarketplaceConversation(conversation: BuySellChatConversation): void {
    const listing = this.marketplaceListings().find(
      ({ id }) => id === conversation.listingId
    );
    if (listing) this.selectedMarketplaceListing.set(listing);
    this.marketplaceConversation.set(conversation);
    this.marketplaceNotice.set('');
    this.refreshMarketplaceChat();
  }

  private loadMarketplaceConversations(): void {
    this.buySellChats.getMyConversations().subscribe({
      next: (conversations) => this.marketplaceConversations.set(conversations),
      error: () => this.marketplaceConversations.set([])
    });
  }

  private refreshMarketplaceChat(): void {
    const conversation = this.marketplaceConversation();
    const userId = String(this.user()?.id ?? '');
    if (!conversation || !userId) {
      return;
    }
    this.buySellChats
      .getMessagesForConversation(conversation.id, userId)
      .subscribe((messages) => this.marketplaceMessages.set(messages));
    this.buySellPayments
      .getPaymentRequests(conversation.id)
      .subscribe((requests) => this.marketplacePaymentRequests.set(requests));
  }

  walletActionTitle(action = this.walletAction()): string {
    return this.walletOperatorFunctions.find(({ code }) => code === action)?.title ?? 'Wallet action';
  }

  closePropertyMarketplace(): void {
    this.propertyMarketplaceOpen.set(false);
    this.propertyFormOpen.set(false);
    this.selectedProperty.set(null);
    this.propertyConversation.set(null);
    this.propertyMessages.set([]);
    this.propertyNotice.set('');
    this.returnToCommunity();
  }

  selectPropertyImage(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;

    const reader = new FileReader();
    reader.addEventListener('load', () =>
      this.propertyImage.set(String(reader.result ?? ''))
    );
    reader.readAsDataURL(file);
  }

  addPropertyListing(): void {
    const user = this.user();
    const title = this.propertyTitle.value.trim();
    const description = this.propertyDescription.value.trim();
    const price = Number(this.propertyPrice.value);
    const bedrooms = Number(this.propertyBedrooms.value);
    const bathrooms = Number(this.propertyBathrooms.value);
    const parkingSpaces = Number(this.propertyParking.value);
    const image = this.propertyImage();

    if (
      !user ||
      !title ||
      !description ||
      !image ||
      !Number.isFinite(price) ||
      price <= 0
    ) {
      this.propertyNotice.set(
        'Add a property picture, title, description and valid price.'
      );
      return;
    }

    this.keytchaProperties
      .createListing({
        title,
        description,
        listingType: this.propertyListingType.value,
        propertyType: this.propertyType.value,
        price,
        bedrooms: Number.isFinite(bedrooms) && bedrooms >= 0 ? bedrooms : 0,
        bathrooms: Number.isFinite(bathrooms) && bathrooms >= 0 ? bathrooms : 0,
        parkingSpaces:
          Number.isFinite(parkingSpaces) && parkingSpaces >= 0 ? parkingSpaces : 0,
        area: this.propertyArea.value.trim() || 'Community area',
        address: this.propertyAddress.value.trim() || undefined,
        images: [image],
        ownerUserId: String(user.id),
        ownerName: `${user.firstName} ${user.lastName}`,
        ownerTelephone: this.profiles.profile().telephoneNumber,
        ownerCommunityName:
          this.communityHeading() === 'My Community'
            ? undefined
            : this.communityHeading(),
        businessProfileId: this.propertyBusinessId.value || undefined,
        businessName: this.businessProfiles().find(
          ({ id }) => id === this.propertyBusinessId.value
        )?.businessName,
        status: 'AVAILABLE'
      })
      .subscribe({
        next: () => {
          this.propertyNotice.set('Property listing published.');
          this.resetPropertyForm();
          this.propertyFormOpen.set(false);
          this.applyPropertyFilters();
        },
        error: (error) =>
          this.propertyNotice.set(
            error.error?.message ?? 'The property listing could not be published.'
          )
      });
  }

  applyPropertyFilters(): void {
    this.keytchaProperties
      .searchListings({
        query: this.propertySearch.value,
        listingType: this.propertyFilterListingType.value as
          | PropertyListingType
          | '',
        propertyType: this.propertyFilterType.value as PropertyType | '',
        area: this.propertyFilterArea.value,
        minPrice: Number(this.propertyFilterMinPrice.value) || undefined,
        maxPrice: Number(this.propertyFilterMaxPrice.value) || undefined,
        minimumBedrooms: Number(this.propertyFilterBedrooms.value) || undefined,
        status: this.propertyFilterStatus.value as
          | PropertyListing['status']
          | ''
      })
      .subscribe((listings) => this.propertyListings.set(listings));
  }

  clearPropertyFilters(): void {
    [
      this.propertySearch,
      this.propertyFilterListingType,
      this.propertyFilterType,
      this.propertyFilterArea,
      this.propertyFilterMinPrice,
      this.propertyFilterMaxPrice,
      this.propertyFilterBedrooms
    ].forEach((control) => control.setValue(''));
    this.propertyFilterStatus.setValue('AVAILABLE');
    this.applyPropertyFilters();
  }

  viewProperty(listing: PropertyListing): void {
    this.selectedProperty.set(listing);
    this.propertyConversation.set(null);
    this.propertyMessages.set([]);
    this.propertyNotice.set('');
  }

  startPropertyConversation(listing: PropertyListing): void {
    this.keytchaProperties.startConversation(listing.id).subscribe({
      next: (conversation) => {
        this.selectedProperty.set(listing);
        this.propertyConversation.set(conversation);
        this.propertyNotice.set(`Enquiry with ${listing.ownerName} is ready.`);
        this.loadPropertyConversations();
        this.refreshPropertyMessages();
      },
      error: (error) =>
        this.propertyNotice.set(
          error.error?.message ?? 'The property enquiry could not be opened.'
        )
    });
  }

  openPropertyConversation(conversation: PropertyConversation): void {
    const listing = this.propertyListings().find(
      ({ id }) => id === conversation.listingId
    );
    if (listing) this.selectedProperty.set(listing);
    this.propertyConversation.set(conversation);
    this.propertyNotice.set('');
    this.refreshPropertyMessages();
  }

  sendPropertyMessage(): void {
    const conversation = this.propertyConversation();
    const messageText = this.propertyChatText.value.trim();
    if (!conversation || !messageText) return;

    this.keytchaProperties.sendMessage(conversation.id, messageText).subscribe({
      next: () => {
        this.propertyChatText.setValue('');
        this.propertyNotice.set('Message sent.');
        this.refreshPropertyMessages();
      },
      error: (error) =>
        this.propertyNotice.set(
          error.error?.message ?? 'Your property message could not be sent.'
        )
    });
  }

  propertyPriceLabel(listing: PropertyListing): string {
    const price = new Intl.NumberFormat('en-ZA', {
      style: 'currency',
      currency: 'ZAR',
      maximumFractionDigits: 0
    }).format(listing.price);
    return listing.listingType === 'RENT' ? `${price} / month` : price;
  }

  private resetPropertyForm(): void {
    this.propertyTitle.setValue('');
    this.propertyDescription.setValue('');
    this.propertyListingType.setValue('RENT');
    this.propertyType.setValue('HOUSE');
    this.propertyPrice.setValue('');
    this.propertyBedrooms.setValue('1');
    this.propertyBathrooms.setValue('1');
    this.propertyParking.setValue('0');
    this.propertyArea.setValue('');
    this.propertyAddress.setValue('');
    this.propertyImage.set('');
  }

  private loadPropertyListings(): void {
    this.keytchaProperties
      .getListings()
      .subscribe((listings) => this.propertyListings.set(listings));
  }

  private loadPropertyConversations(): void {
    this.keytchaProperties.getConversations().subscribe({
      next: (conversations) => this.propertyConversations.set(conversations),
      error: () => this.propertyConversations.set([])
    });
  }

  private refreshPropertyMessages(): void {
    const conversation = this.propertyConversation();
    if (!conversation) return;
    this.keytchaProperties
      .getMessages(conversation.id)
      .subscribe((messages) => this.propertyMessages.set(messages));
  }

  closeJobs(): void {
    this.jobsOpen.set(false);
    this.jobFormOpen.set(false);
    this.selectedJob.set(null);
    this.jobConversation.set(null);
    this.jobMessages.set([]);
    this.jobPaymentRequests.set([]);
    this.jobNotice.set('');
    this.returnToCommunity();
  }

  private returnToCommunity(): void {
    if (this.returnToCommunityOnClose) {
      void this.router.navigate(['/community'], {queryParams:{communityId:this.route.snapshot.queryParamMap.get('communityId')}});
    }
  }

  addJobListing(): void {
    const user = this.user();
    const title = this.jobTitle.value.trim();
    const company = this.jobCompany.value.trim();
    const location = this.jobLocation.value.trim();
    const salary = Number(this.jobSalary.value);
    const description = this.jobDescription.value.trim();

    if (!user || !title || !company || !location || !description) {
      window.alert('Complete all job details before publishing.');
      return;
    }

    this.jobListingService.createJobListing({
      title,
      description,
      category: this.jobCategory.value,
      jobType: company,
      employmentType: this.jobType.value,
      workMode: this.jobWorkMode.value,
      area: location,
      paymentAmount: Number.isFinite(salary) && salary > 0 ? salary : undefined,
      paymentFrequency: this.jobPaymentFrequency.value,
      listedByUserId: String(user.id),
      listedByUserName: `${user.firstName} ${user.lastName}`,
      listedByCommunityName:
        this.communityHeading() === 'My Community' ? undefined : this.communityHeading(),
      listerRating: 5,
      businessProfileId: this.jobBusinessId.value || undefined,
      businessName: this.businessProfiles().find(
        ({ id }) => id === this.jobBusinessId.value
      )?.businessName,
      status: 'OPEN'
    }).subscribe(() => this.applyJobFilters());
    this.jobTitle.setValue('');
    this.jobCompany.setValue('');
    this.jobLocation.setValue('');
    this.jobType.setValue('FULL_TIME');
    this.jobSalary.setValue('');
    this.jobDescription.setValue('');
    this.jobCategory.setValue('Other');
    this.jobType.setValue('FULL_TIME');
    this.jobWorkMode.setValue('ON_SITE');
    this.jobFormOpen.set(false);
  }

  applyJobFilters(): void {
    this.jobListingService.searchJobs({
      query: this.jobSearch.value,
      area: this.jobFilterArea.value,
      category: this.jobFilterCategory.value,
      employmentType: this.jobFilterEmployment.value as EmploymentType | '',
      workMode: this.jobFilterWorkMode.value as 'REMOTE' | 'ON_SITE' | 'HYBRID' | '',
      minPayment: Number(this.jobFilterMinPay.value) || undefined,
      maxPayment: Number(this.jobFilterMaxPay.value) || undefined,
      community: this.jobFilterCommunity.value,
      status: this.jobFilterStatus.value as JobSearchListing['status'] | ''
    }).subscribe((jobs) => this.jobListings.set(jobs));
  }

  clearJobFilters(): void {
    [
      this.jobSearch,
      this.jobFilterArea,
      this.jobFilterCategory,
      this.jobFilterEmployment,
      this.jobFilterWorkMode,
      this.jobFilterMinPay,
      this.jobFilterMaxPay,
      this.jobFilterCommunity
    ].forEach((control) => control.setValue(''));
    this.jobFilterStatus.setValue('OPEN');
    this.applyJobFilters();
  }

  viewJob(job: JobSearchListing): void {
    this.selectedJob.set(job);
    this.jobNotice.set('');
  }

  applyForSelectedJob(job: JobSearchListing): void {
    const user = this.user();
    if (!user || String(user.id) === job.listedByUserId) {
      this.jobNotice.set('You cannot apply for your own job listing.');
      return;
    }
    this.jobApplications.applyForJob(job.id, String(user.id), {
      applicantName: `${user.firstName} ${user.lastName}`,
      shortMessage: this.jobApplicationMessage.value.trim() || 'I am interested in this opportunity.'
    }).subscribe((application) => {
      this.jobApplicationMessage.setValue('');
      this.jobNotice.set(`Application ${application.status.toLowerCase()} successfully.`);
      this.loadMyJobApplications();
      this.startJobChat(job, application);
    });
  }

  startJobChat(job: JobSearchListing, application?: JobApplication): void {
    const currentUserId = String(this.user()?.id ?? '');
    if (!currentUserId) return;
    const applicantUserId = currentUserId === job.listedByUserId ? 'demo-applicant' : currentUserId;
    this.jobChats.startChatForJob(job.id, applicantUserId, job.listedByUserId)
      .subscribe((conversation) => {
        this.selectedJob.set(job);
        this.jobConversation.set(conversation);
        if (application) {
          this.jobChats.sendJobChatMessage(conversation.id, {
            senderUserId: applicantUserId,
            messageType: 'APPLICATION',
            messageText: application.shortMessage,
            applicationId: application.id
          }).subscribe();
        }
        this.refreshJobChat();
      });
  }

  sendJobMessage(): void {
    const conversation = this.jobConversation();
    const text = this.jobChatText.value.trim();
    if (!conversation || !text) return;
    this.jobChats.sendJobChatMessage(conversation.id, {
      senderUserId: this.currentUserId(),
      messageType: 'TEXT',
      messageText: text
    }).subscribe(() => {
      this.jobChatText.setValue('');
      this.refreshJobChat();
    });
  }

  sendInterviewRequest(): void {
    const conversation = this.jobConversation();
    const application = this.myJobApplications().find(({ jobId }) => jobId === conversation?.jobId);
    if (!conversation || !application || !this.isSelectedJobLister()) {
      this.jobNotice.set('An application is required before sending an interview request.');
      return;
    }
    this.jobChats.sendInterviewRequest(
      conversation.id,
      application.id,
      'You are invited to an interview. Please reply with your availability.',
      this.currentUserId()
    ).subscribe(() => this.refreshJobChat());
  }

  sendJobPaymentRequest(): void {
    const conversation = this.jobConversation();
    const job = this.selectedJob();
    const amount = Number(this.jobPaymentAmount.value);
    if (!conversation || !job || !Number.isFinite(amount) || amount <= 0) {
      this.jobNotice.set('Enter a valid job payment amount.');
      return;
    }
    const otherUserId =
      this.currentUserId() === conversation.applicantUserId
        ? conversation.listerUserId
        : conversation.applicantUserId;
    this.jobPayments.sendPaymentRequest(conversation.id, {
      jobId: job.id,
      requestedByUserId: this.currentUserId(),
      requestedFromUserId: otherUserId,
      requestedAmount: amount,
      description: `Payment request for ${job.title}`
    }).subscribe(() => {
      this.jobPaymentAmount.setValue('');
      this.jobNotice.set('Job payment request sent.');
      this.refreshJobChat();
    });
  }

  payJobRequest(request: JobPaymentRequest): void {
    if (!this.subscriptionFor('wallet')) {
      this.jobNotice.set('Activate My Wallet before paying this request.');
      return;
    }
    this.jobPayments.payJobPaymentRequest(request.id, this.currentUserId()).subscribe({
      next: (paid) => {
        this.walletBalance.update((balance) => balance - paid.requestedAmount);
        this.walletTransactions.update((transactions) => [{
          description: paid.description,
          date: 'Today',
          amount: -paid.requestedAmount
        }, ...transactions]);
        this.jobNotice.set(`Job payment of R${paid.requestedAmount.toFixed(2)} completed.`);
        this.refreshJobChat();
      },
      error: (error) => this.jobNotice.set(error.message)
    });
  }

  declineJobRequest(request: JobPaymentRequest): void {
    this.jobPayments.declinePaymentRequest(request.id, this.currentUserId()).subscribe((declined) => {
      this.jobNotice.set(declined ? 'Job payment request declined.' : 'This request cannot be declined.');
      this.refreshJobChat();
    });
  }

  isSelectedJobLister(): boolean {
    return this.selectedJob()?.listedByUserId === this.currentUserId();
  }

  private loadJobListings(): void {
    this.jobListingService.getJobListings().subscribe((jobs) => this.jobListings.set(jobs));
  }

  private loadMyJobApplications(): void {
    this.jobApplications.getApplicationsByApplicant(this.currentUserId()).subscribe((applications) =>
      this.myJobApplications.set(applications)
    );
  }

  private refreshJobChat(): void {
    const conversation = this.jobConversation();
    if (!conversation) return;
    this.jobChats.getMessagesForConversation(conversation.id, this.currentUserId())
      .subscribe((messages) => this.jobMessages.set(messages));
    this.jobPayments.getPaymentRequests(conversation.id)
      .subscribe((requests) => this.jobPaymentRequests.set(requests));
  }

  completeVasPurchase(): void {
    const planCode = this.selectedPlanCode();
    const account = this.vasAccount.value.trim();
    const confirmedAccount = this.vasConfirmAccount.value.trim();
    const amount = Number(this.vasAmount.value);

    if (!this.subscriptionFor('wallet')) {
      this.subscriptionError.set('Activate My Wallet before completing this purchase.');
      return;
    }
    if (!account || account !== confirmedAccount) {
      this.subscriptionError.set(
        planCode === 'electricity'
          ? 'Meter number and confirmation must match.'
          : 'Cellphone number and confirmation must match.'
      );
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      this.subscriptionError.set('Enter a valid purchase amount or select a data bundle.');
      return;
    }
    if (amount > this.walletBalance()) {
      this.subscriptionError.set(
        'Insufficient wallet balance. Please top up your wallet to complete this purchase.'
      );
      return;
    }

    if (planCode === 'electricity') {
      if (!this.vasProvider.value) {
        this.subscriptionError.set('Select an electricity provider.');
        return;
      }
      this.electricity
        .validateMeterNumber(account, this.vasProvider.value)
        .subscribe((valid) => {
          if (!valid) {
            this.subscriptionError.set('Enter a valid meter number.');
            return;
          }
          this.electricity.purchaseElectricity({
            userId: this.currentUserId(),
            buyingFor: this.vasBuyingFor.value,
            recipientName: this.vasRecipientName.value.trim() || undefined,
            meterNumber: account,
            provider: this.vasProvider.value,
            amount
          }).subscribe((purchase) => {
            this.finishVasPurchase(
              amount,
              `Electricity purchase: ${purchase.provider}`,
              `${purchase.reference} · Token ${purchase.token}`
            );
            this.saveCurrentVasBeneficiary('ELECTRICITY');
          });
        });
      return;
    }

    if (!/^0\d{9}$/.test(account)) {
      this.subscriptionError.set('Enter a valid 10-digit cellphone number.');
      return;
    }
    if (!this.vasNetwork.value) {
      this.subscriptionError.set('Select a mobile network.');
      return;
    }

    const purchase = {
      userId: this.currentUserId(),
      purchaseType: this.vasPurchaseType.value,
      buyingFor: this.vasBuyingFor.value,
      recipientName: this.vasRecipientName.value.trim() || undefined,
      cellphoneNumber: account,
      network: this.vasNetwork.value,
      amount,
      bundleName: this.vasBundleName.value || undefined,
      dataSize: this.vasBundles().find(
        ({ bundleName }) => bundleName === this.vasBundleName.value
      )?.dataSize,
      validityPeriod: this.vasBundles().find(
        ({ bundleName }) => bundleName === this.vasBundleName.value
      )?.validityPeriod
    };
    const request =
      this.vasPurchaseType.value === 'DATA'
        ? this.airtimeData.purchaseData(purchase)
        : this.vasPurchaseType.value === 'COMBO'
          ? this.airtimeData.purchaseCombo(purchase)
          : this.airtimeData.purchaseAirtime(purchase);
    request.subscribe((completed) => {
      this.finishVasPurchase(
        amount,
        `${completed.purchaseType} purchase: ${completed.cellphoneNumber}`,
        completed.reference
      );
      this.saveCurrentVasBeneficiary(
        completed.purchaseType === 'DATA' ? 'DATA' : 'AIRTIME'
      );
    });
  }

  completeVumaDataPurchase(): void {
    const bundle = this.selectedVumaBundle();
    const fibreAccount = this.vumaFibreAccount.value.trim();

    if (!bundle) {
      this.subscriptionError.set('Choose a Vuma Force data bundle.');
      return;
    }

    if (!fibreAccount || fibreAccount.length < 6) {
      this.subscriptionError.set('Enter the Vuma Force account or linked cellphone number.');
      return;
    }

    this.walletBalance.update((balance) => balance - bundle.price);
    this.walletTransactions.update((transactions) => [
      {
        description: `Vuma Force data: ${bundle.dataSize}`,
        date: 'Today',
        amount: -bundle.price
      },
      ...transactions
    ]);
    this.subscriptionError.set('');
    this.vumaDataPurchaseComplete.set(
      `Vuma Force data purchase successful. ${bundle.dataSize} loaded for ${fibreAccount}.`
    );
  }

  onVasBuyingForChange(): void {
    const phone =
      this.vasBuyingFor.value === 'MYSELF'
        ? this.profiles.profile().telephoneNumber
        : '';
    this.vasAccount.setValue(phone);
    this.vasConfirmAccount.setValue(phone);
    this.vasRecipientName.setValue('');
    this.vasSelectedBeneficiary.setValue('');
  }

  onVasNetworkChange(): void {
    this.vasBundleName.setValue('');
    this.loadVasBundles();
  }

  selectVasBundle(): void {
    const bundle = this.vasBundles().find(
      ({ bundleName }) => bundleName === this.vasBundleName.value
    );
    if (bundle) {
      this.vasAmount.setValue(String(bundle.price));
    }
  }

  selectVasBeneficiary(): void {
    const beneficiary = this.savedVasBeneficiaries().find(
      ({ id }) => id === this.vasSelectedBeneficiary.value
    );
    if (!beneficiary) return;
    this.vasBuyingFor.setValue('SOMEONE_ELSE');
    this.vasRecipientName.setValue(beneficiary.beneficiaryName);
    const account = beneficiary.cellphoneNumber ?? beneficiary.meterNumber ?? '';
    this.vasAccount.setValue(account);
    this.vasConfirmAccount.setValue(account);
    if (beneficiary.network) {
      this.vasNetwork.setValue(
        beneficiary.network as AirtimeDataPurchase['network']
      );
      this.loadVasBundles();
    }
    if (beneficiary.provider) this.vasProvider.setValue(beneficiary.provider);
  }

  deleteSelectedVasBeneficiary(): void {
    const beneficiaryId = this.vasSelectedBeneficiary.value;
    if (!beneficiaryId) return;
    this.beneficiaries
      .deleteBeneficiary(beneficiaryId, this.currentUserId())
      .subscribe(() => {
        this.vasSelectedBeneficiary.setValue('');
        this.loadVasBeneficiaries();
      });
  }

  private finishVasPurchase(amount: number, description: string, reference: string): void {
    this.walletBalance.update((balance) => balance - amount);
    this.walletTransactions.update((transactions) => [
      { description, date: 'Today', amount: -amount },
      ...transactions
    ]);
    this.subscriptionError.set('');
    this.vasPurchaseComplete.set(`Purchase successful. Reference ${reference}`);
  }

  private saveCurrentVasBeneficiary(
    beneficiaryType: SavedBeneficiary['beneficiaryType']
  ): void {
    if (!this.vasSaveBeneficiary.value || this.vasBuyingFor.value !== 'SOMEONE_ELSE') {
      return;
    }
    this.beneficiaries.addBeneficiary({
      userId: this.currentUserId(),
      beneficiaryName: this.vasRecipientName.value.trim() || 'Saved recipient',
      beneficiaryType,
      cellphoneNumber:
        beneficiaryType === 'ELECTRICITY' ? undefined : this.vasAccount.value.trim(),
      network:
        beneficiaryType === 'ELECTRICITY' ? undefined : this.vasNetwork.value,
      meterNumber:
        beneficiaryType === 'ELECTRICITY' ? this.vasAccount.value.trim() : undefined,
      provider:
        beneficiaryType === 'ELECTRICITY' ? this.vasProvider.value : undefined
    }).subscribe(() => this.loadVasBeneficiaries());
  }

  private loadVasBeneficiaries(): void {
    this.beneficiaries
      .getSavedBeneficiaries(this.currentUserId())
      .subscribe((items) => this.savedVasBeneficiaries.set(items));
  }

  private loadVasBundles(): void {
    this.airtimeData
      .getDataBundles(this.vasNetwork.value)
      .subscribe((bundles) => this.vasBundles.set(bundles));
  }

  vasPurchaseEnabled(service: Service): boolean {
    return service.code === 'vas-services' && Boolean(this.subscriptionFor(service.code));
  }

  resetServices(): void {
    if (
      this.resetLoading() ||
      !window.confirm(
        'Start again? This permanently deletes all subscriptions, applications, accepted Terms and Conditions evidence, and documents created or uploaded for you. Your account, profile, roles and community will remain.'
      )
    ) {
      return;
    }

    this.resetLoading.set(true);
    this.auth.resetServiceSubscriptions().subscribe({
      next: () => {
        this.subscriptions.set([]);
        this.stepUpApplicationStatus.set(null);
        this.selectedService.set(null);
        this.resetLoading.set(false);
      },
      error: () => {
        this.resetLoading.set(false);
        window.alert('The services could not be reset. Please try again.');
      }
    });
  }

  readonly cancellingService = signal('');

  unsubscribeService(service: Service): void {
    const subscription = this.subscriptionFor(service.code);
    if (!subscription || this.cancellingService() || !window.confirm(`Unsubscribe from ${this.serviceDisplayName(service)}? Future renewals will stop. Any paid access continues until expiry. Your documents and history will be kept.`)) return;
    this.cancellingService.set(service.code);
    this.auth.cancelSubscription(subscription).subscribe({
      next: result => {
        this.auth.getSubscriptions().subscribe({
          next: rows => { this.subscriptions.set(rows); this.cancellingService.set(''); window.alert(result.message); },
          error: () => { this.cancellingService.set(''); window.alert('Unsubscribed. Please refresh to update your services.'); }
        });
      },
      error: () => { this.cancellingService.set(''); window.alert('Could not unsubscribe. Please try again.'); }
    });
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

  toggleAssistant(): void {
    this.assistantOpen.update((open) => !open);
  }

  askAssistant(): void {
    const question = this.assistantQuestion.value.trim();

    if (!question) {
      return;
    }

    this.assistantMessages.update((messages) => [
      ...messages,
      { role: 'user', text: question },
      { role: 'assistant', text: this.answerAssistantQuestion(question) }
    ]);
    this.assistantQuestion.setValue('');
  }

  askSuggestedQuestion(question: string): void {
    this.assistantQuestion.setValue(question);
    this.askAssistant();
  }

  private answerAssistantQuestion(question: string): string {
    const normalized = question.toLowerCase();

    if (normalized.includes('funeral')) {
      return 'Funeral Services costs R50 for a single subscription or R75 for a family subscription. Select Explore on the Funeral Services card to choose a plan.';
    }

    if (normalized.includes('job') || normalized.includes('employment') || normalized.includes('work')) {
      return 'Job Search is free to activate and helps you browse local job listings and employment opportunities.';
    }

    if (normalized.includes('wallet') || normalized.includes('send money') || normalized.includes('receive money')) {
      return 'Wallet is free to activate. It is designed for sending money to and receiving money from other community members.';
    }

    if (normalized.includes('referr')) {
      return 'Referral is free. You can earn R0.50 per month for every active member you refer.';
    }

    if (normalized.includes('community') || normalized.includes('friend')) {
      return 'My Community is free and opens your church dashboard, announcements, events and member chat.';
    }

    if (normalized.includes('airtime') || normalized.includes('data') || normalized.includes('electricity') || normalized.includes('vas')) {
      return 'VAS Services lets you buy airtime or data and prepaid electricity from one place.';
    }

    if (normalized.includes('education') || normalized.includes('eduu') || normalized.includes('learn')) {
      return 'EduU is a free education service with learning resources and opportunities to help you grow.';
    }

    if (normalized.includes('vuma') || normalized.includes('fibre') || normalized.includes('internet')) {
      return 'Vuma Force lets you explore fast home fibre connectivity and register an enquiry.';
    }

    if (normalized.includes('ride') || normalized.includes('lift') || normalized.includes('transport')) {
      return 'Catch a Ride helps members find or offer local lifts.';
    }

    if (normalized.includes('kzncc') || normalized.includes('christian council')) {
      return 'KZNCC membership costs R7 per month and gives access to KZNCC community services and member advantages.';
    }

    if (normalized.includes('buy and sell') || normalized.includes('exchange products')) {
      return 'Buy and Sell is free to activate and lets community members buy, sell and exchange products.';
    }

    if (normalized.includes('subscribe') || normalized.includes('service')) {
      return 'Choose a service card and select Subscribe. Free services activate immediately, while paid services show their available plan and price.';
    }

    return 'I can help with Funeral Services, Job Search, Wallet, Referral, My Community, VAS Services, EduU, Vuma Force, Catch a Lift and Buy and Sell.';
  }

  logout(): void {
    this.auth.logout();
    void this.router.navigate(['/login']);
  }
}
