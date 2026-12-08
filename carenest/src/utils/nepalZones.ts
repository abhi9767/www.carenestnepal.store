import { StoreOfferSettings } from '../types';

export type NepalDeliveryZoneId =
  | 'kathmandu_valley'
  | 'chitwan_pokhara'
  | 'outside_valley';

export interface NepalZoneResolution {
  zoneId: NepalDeliveryZoneId;
  zoneLabel: string;
  courierChannel: string;
  etaLabel: string;
  feeNpr: number;
}

const VALLEY_KEYWORDS = [
  'kathmandu',
  'lalitpur',
  'bhaktapur',
  'patan',
  'kirtipur',
  'thimi',
  'madhyapur',
  'budhanilkantha',
  'tokha',
  'baneswor',
  'jhamsikhel',
  'sanepa',
  'lazimpat',
  'pulchowk',
  'boudha',
];

const CHITWAN_POKHARA_KEYWORDS = [
  'bharatpur',
  'chitwan',
  'pokhara',
  'kaski',
  'nawalpur',
  'nawalparasi',
  'hetauda',
  'makwanpur',
  'tanahun',
  'bandipur',
  'damauli',
  'gorkha',
  'lamjung',
  'besisahar',
  'dhading',
  'kavre',
  'banepa',
  'dhulikhel',
  'butwal',
  'siddharthanagar',
  'rupandehi',
  'tansen',
  'palpa',
];

export function resolveNepalDeliveryZone(
  cityOrDistrict: string | undefined,
  settings?: StoreOfferSettings
): NepalZoneResolution {
  const clean = (cityOrDistrict || '').trim().toLowerCase();

  const valleyFee = Math.max(
    0,
    Math.round(settings?.valleyFeeNpr ?? 100)
  );
  const regionalFee = Math.max(
    0,
    Math.round(settings?.regionalFeeNpr ?? 120)
  );
  const outsideFee = Math.max(
    0,
    Math.round(settings?.outsideValleyFeeNpr ?? settings?.deliveryFeeNpr ?? 150)
  );

  if (VALLEY_KEYWORDS.some((kw) => clean.includes(kw))) {
    return {
      zoneId: 'kathmandu_valley',
      zoneLabel: 'Kathmandu Valley Zone',
      courierChannel: 'Kathmandu Valley Express',
      etaLabel: 'Same / Next-Day Valley Rider',
      feeNpr: valleyFee,
    };
  }

  if (CHITWAN_POKHARA_KEYWORDS.some((kw) => clean.includes(kw))) {
    return {
      zoneId: 'chitwan_pokhara',
      zoneLabel: 'Chitwan Lab & Highway Zone',
      courierChannel:
        clean.includes('bharatpur') || clean.includes('chitwan')
          ? 'Chitwan Direct Dispatch'
          : 'Regional Express Courier',
      etaLabel: '1–2 Days Direct Dispatch',
      feeNpr: regionalFee,
    };
  }

  return {
    zoneId: 'outside_valley',
    zoneLabel: 'Nationwide 77-District Zone',
    courierChannel: 'Nationwide Nepal Air & Road Courier',
    etaLabel: '2–4 Days Nationwide Nepal',
    feeNpr: outsideFee,
  };
}
