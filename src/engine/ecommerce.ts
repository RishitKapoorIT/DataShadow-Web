import { detectSensitiveValue } from './classifier';

export type EcommerceCategory = 'electronics' | 'home' | 'fitness' | 'books';
export type PriceTierBand = 'budget' | 'mid' | 'premium';

export interface EcommerceLocalProfile {
  recentSearches: string[];
  cartItems: string[];
  wishlistTags: string[];
  maxBudgetInr: number;
  deliveryPinOrAddress: string;
}

export interface EcommerceWirePayload {
  categoryAffinity: EcommerceCategory;
  priceTierBand: PriceTierBand;
}

export interface CatalogItem {
  id: string;
  title: string;
  category: EcommerceCategory;
  priceTierBand: PriceTierBand;
  priceInr: number;
  tags: string[];
  rating: number;
}

export interface RecommendResponse {
  bandId: string;
  items: CatalogItem[];
  source: 'REMOTE_SERVER' | 'LOCAL_CACHE';
}

export interface RankedRecommendation extends CatalogItem {
  localScore: number;
  withinBudget: boolean;
  matchReason: string;
}

export const ECOMMERCE_PRESETS: Array<{
  id: string;
  label: string;
  profile: EcommerceLocalProfile;
}> = [
  {
    id: 'desk_setup',
    label: 'Desk & Audio Setup',
    profile: {
      recentSearches: ['ergonomic mechanical keyboard', 'usb-c monitor light bar', 'noise cancelling headphones'],
      cartItems: ['Braided USB-C Cable'],
      wishlistTags: ['wireless', 'ergonomic', 'usb-c'],
      maxBudgetInr: 8500,
      deliveryPinOrAddress: '400001 · Flat 4B, Marine Lines, Mumbai',
    },
  },
  {
    id: 'home_fitness',
    label: 'Home Fitness Upgrade',
    profile: {
      recentSearches: ['adjustable dumbbell set', 'yoga mat 8mm', 'resistance bands'],
      cartItems: ['Skipping Rope'],
      wishlistTags: ['compact', 'home-gym'],
      maxBudgetInr: 4500,
      deliveryPinOrAddress: '560001 · MG Road, Bengaluru',
    },
  },
];

export const FALLBACK_CATALOG_ITEMS: CatalogItem[] = [
  {
    id: 'ec-101',
    title: 'Keychron-Style Wireless Mechanical Keyboard',
    category: 'electronics',
    priceTierBand: 'mid',
    priceInr: 6499,
    tags: ['wireless', 'ergonomic', 'usb-c'],
    rating: 4.7,
  },
  {
    id: 'ec-102',
    title: 'USB-C Monitor Light Bar (Auto-Dimming)',
    category: 'electronics',
    priceTierBand: 'mid',
    priceInr: 3299,
    tags: ['usb-c', 'desk'],
    rating: 4.6,
  },
  {
    id: 'ec-103',
    title: 'Studio ANC Over-Ear Headphones',
    category: 'electronics',
    priceTierBand: 'mid',
    priceInr: 11999,
    tags: ['wireless', 'audio'],
    rating: 4.8,
  },
  {
    id: 'fit-201',
    title: 'Compact 12kg Adjustable Dumbbell Pair',
    category: 'fitness',
    priceTierBand: 'mid',
    priceInr: 4199,
    tags: ['compact', 'home-gym'],
    rating: 4.6,
  },
  {
    id: 'fit-202',
    title: 'Non-Slip 8mm TPE Yoga Mat',
    category: 'fitness',
    priceTierBand: 'budget',
    priceInr: 1299,
    tags: ['compact', 'home-gym'],
    rating: 4.5,
  },
];

export function classifyEcommerceProfile(profile: EcommerceLocalProfile): {
  totalFields: number;
  sensitiveCount: number;
  flaggedPatterns: string[];
} {
  const flaggedPatterns: string[] = [];
  const textSamples = [
    ...profile.recentSearches,
    ...profile.cartItems,
    profile.deliveryPinOrAddress,
  ];
  for (const sample of textSamples) {
    const hit = detectSensitiveValue(sample);
    if (hit) flaggedPatterns.push(hit.label);
  }
  // Searches, cart, wishlist, exact budget, and delivery address are all sensitive locally
  return {
    totalFields: 5,
    sensitiveCount: 5,
    flaggedPatterns,
  };
}

export function minimizeEcommerceProfile(
  profile: EcommerceLocalProfile,
  transmitted: boolean
): {
  wirePayload: EcommerceWirePayload;
  rawBytes: number;
  minimizedBytes: number;
  byteReductionPct: number;
  fieldsTransmitted: number;
  totalFields: number;
} {
  const joined = `${profile.recentSearches.join(' ')} ${profile.wishlistTags.join(' ')}`.toLowerCase();
  let categoryAffinity: EcommerceCategory = 'electronics';
  if (/(dumbbell|yoga|fitness|gym|band|workout)/.test(joined)) {
    categoryAffinity = 'fitness';
  } else if (/(lamp|chair|desk|kitchen|organizer|home)/.test(joined)) {
    categoryAffinity = 'home';
  } else if (/(book|novel|guide|paperback)/.test(joined)) {
    categoryAffinity = 'books';
  }

  let priceTierBand: PriceTierBand = 'mid';
  if (profile.maxBudgetInr < 3000) {
    priceTierBand = 'budget';
  } else if (profile.maxBudgetInr > 15000) {
    priceTierBand = 'premium';
  }

  const wirePayload: EcommerceWirePayload = { categoryAffinity, priceTierBand };
  const rawBytes = new TextEncoder().encode(JSON.stringify(profile)).length;
  const minimizedBytes = transmitted
    ? new TextEncoder().encode(JSON.stringify(wirePayload)).length
    : 0;
  const byteReductionPct =
    rawBytes > 0 ? Number((((rawBytes - minimizedBytes) / rawBytes) * 100).toFixed(1)) : 0;

  return {
    wirePayload,
    rawBytes,
    minimizedBytes,
    byteReductionPct,
    fieldsTransmitted: transmitted ? 2 : 0,
    totalFields: 5,
  };
}

/** Re-ranks generalized catalog items locally using exact user budget, cart, and wishlist tags. */
export function reconstructRecommendationsLocally(
  profile: EcommerceLocalProfile,
  response: RecommendResponse
): RankedRecommendation[] {
  const cartSet = new Set(profile.cartItems.map((c) => c.toLowerCase()));
  const wishlistSet = new Set(profile.wishlistTags.map((t) => t.toLowerCase()));

  return response.items
    .filter((item) => !cartSet.has(item.title.toLowerCase()))
    .map((item) => {
      const withinBudget = item.priceInr <= profile.maxBudgetInr;
      const tagMatches = item.tags.filter((t) => wishlistSet.has(t.toLowerCase()));
      const localScore =
        (withinBudget ? 50 : 0) + tagMatches.length * 20 + Math.round(item.rating * 5);
      const matchReason = withinBudget
        ? tagMatches.length > 0
          ? `Within ₹${profile.maxBudgetInr.toLocaleString('en-IN')} budget · matches ${tagMatches.join(', ')}`
          : `Within ₹${profile.maxBudgetInr.toLocaleString('en-IN')} budget`
        : `Above your ₹${profile.maxBudgetInr.toLocaleString('en-IN')} local budget`;
      return {
        ...item,
        localScore,
        withinBudget,
        matchReason,
      };
    })
    .sort((a, b) => b.localScore - a.localScore);
}
