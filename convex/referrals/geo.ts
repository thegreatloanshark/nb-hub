// @ts-nocheck
// Copied from NB Referrals lib/india-geo.js: free-text city -> {city, state}.
// City -> state mapping for referral leads. The referral form accepts free-text cities, so
// matching is forgiving: case, punctuation, spacing, common alternate spellings and frequently
// typed district names are all recognised. Anything unrecognised stays "unmapped" (state null)
// and is only visible to Pan India Super Admins.

export const STATES = Object.freeze([
  'Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Goa','Gujarat','Haryana',
  'Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra','Manipur',
  'Meghalaya','Mizoram','Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana',
  'Tripura','Uttar Pradesh','Uttarakhand','West Bengal','Andaman and Nicobar Islands','Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu','Delhi','Jammu and Kashmir','Ladakh','Lakshadweep','Puducherry'
]);

const key = v => String(v ?? '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');

const STATE_ALIASES = {
  ap: 'Andhra Pradesh', andhra: 'Andhra Pradesh', ts: 'Telangana', tg: 'Telangana', telengana: 'Telangana',
  ka: 'Karnataka', mh: 'Maharashtra', tn: 'Tamil Nadu', up: 'Uttar Pradesh', mp: 'Madhya Pradesh',
  wb: 'West Bengal', orissa: 'Odisha', newdelhi: 'Delhi', ncr: 'Delhi', delhincr: 'Delhi', nctofdelhi: 'Delhi',
  pondicherry: 'Puducherry', jk: 'Jammu and Kashmir', jandk: 'Jammu and Kashmir', uttaranchal: 'Uttarakhand',
  chattisgarh: 'Chhattisgarh', hp: 'Himachal Pradesh', uk: 'Uttarakhand', rj: 'Rajasthan', gj: 'Gujarat',
  kl: 'Kerala', pb: 'Punjab', hr: 'Haryana', br: 'Bihar', od: 'Odisha', jh: 'Jharkhand', cg: 'Chhattisgarh',
  dnhdd: 'Dadra and Nagar Haveli and Daman and Diu', andaman: 'Andaman and Nicobar Islands'
};
const STATE_KEYS = new Map(STATES.map(s => [key(s), s]));
for (const [k, s] of Object.entries(STATE_ALIASES)) STATE_KEYS.set(k, s);

/** Canonical state name for a typed state ("telangana", "TS", "Orissa"), or null. */
export function resolveState(v) { return STATE_KEYS.get(key(v)) || null; }

// state -> canonical cities (the form's suggestion list plus common additions)
const CITIES = {
  'Andhra Pradesh': ['Visakhapatnam','Vijayawada','Guntur','Nellore','Kurnool','Tirupati','Rajahmundry','Anantapur','Kadapa','Kakinada','Eluru','Ongole','Chittoor','Srikakulam','Vizianagaram','Machilipatnam','Tenali','Nandyal','Bhimavaram','Amaravati','Proddatur','Hindupur'],
  'Telangana': ['Hyderabad','Secunderabad','Warangal','Hanumakonda','Karimnagar','Nizamabad','Khammam','Mahabubnagar','Nalgonda','Adilabad','Siddipet','Sangareddy','Medak','Suryapet','Ramagundam','Miryalaguda'],
  'Karnataka': ['Bengaluru','Mysuru','Mangaluru','Hubballi','Dharwad','Belagavi','Kalaburagi','Ballari','Shivamogga','Tumakuru','Davanagere','Bidar','Raichur','Hassan','Udupi','Vijayapura','Hosapete','Chitradurga'],
  'Maharashtra': ['Mumbai','Navi Mumbai','Thane','Kalyan','Vasai-Virar','Pune','Pimpri-Chinchwad','Nagpur','Nashik','Aurangabad','Solapur','Kolhapur','Amravati','Satara','Sangli','Latur','Nanded','Jalgaon','Ahmednagar','Akola','Dhule','Panvel'],
  'Tamil Nadu': ['Chennai','Coimbatore','Madurai','Tiruchirappalli','Salem','Erode','Tirunelveli','Vellore','Thanjavur','Tiruppur','Hosur','Thoothukudi'],
  'Kerala': ['Thiruvananthapuram','Kochi','Kozhikode','Thrissur','Kollam','Alappuzha','Palakkad','Kannur','Kottayam','Malappuram'],
  'Gujarat': ['Ahmedabad','Surat','Vadodara','Rajkot','Bhavnagar','Jamnagar','Gandhinagar','Junagadh','Anand'],
  'Rajasthan': ['Jaipur','Jodhpur','Udaipur','Kota','Ajmer','Bikaner','Bhilwara','Bharatpur','Alwar','Sikar'],
  'Uttar Pradesh': ['Lucknow','Kanpur','Agra','Varanasi','Prayagraj','Ghaziabad','Noida','Greater Noida','Meerut','Aligarh','Bareilly','Moradabad','Gorakhpur','Jhansi','Mathura','Firozabad','Ayodhya'],
  'Delhi': ['Delhi'],
  'Haryana': ['Gurugram','Faridabad','Karnal','Rohtak','Sonipat','Panipat','Yamunanagar','Hisar','Ambala'],
  'Punjab': ['Ludhiana','Amritsar','Jalandhar','Patiala','Bathinda','Mohali'],
  'Chandigarh': ['Chandigarh'],
  'Himachal Pradesh': ['Shimla','Dharamshala','Mandi','Solan'],
  'Uttarakhand': ['Dehradun','Haridwar','Haldwani','Rishikesh','Roorkee'],
  'Jammu and Kashmir': ['Jammu','Srinagar'],
  'Madhya Pradesh': ['Bhopal','Indore','Gwalior','Jabalpur','Ujjain','Sagar'],
  'Chhattisgarh': ['Raipur','Bhilai','Bilaspur','Durg','Korba'],
  'Bihar': ['Patna','Gaya','Bhagalpur','Muzaffarpur','Darbhanga'],
  'Jharkhand': ['Ranchi','Jamshedpur','Dhanbad','Bokaro'],
  'Odisha': ['Bhubaneswar','Cuttack','Rourkela','Berhampur','Sambalpur','Puri'],
  'West Bengal': ['Kolkata','Howrah','Durgapur','Asansol','Siliguri'],
  'Assam': ['Guwahati','Dibrugarh','Silchar','Jorhat'],
  'Tripura': ['Agartala'], 'Mizoram': ['Aizawl'], 'Sikkim': ['Gangtok'], 'Manipur': ['Imphal'],
  'Nagaland': ['Kohima','Dimapur'], 'Meghalaya': ['Shillong'], 'Arunachal Pradesh': ['Itanagar'],
  'Goa': ['Panaji','Margao','Vasco da Gama','Mapusa'],
  'Puducherry': ['Puducherry']
};

// alternate spellings / districts -> canonical city (or district name shown as the city)
const CITY_ALIASES = {
  bangalore: 'Bengaluru', blr: 'Bengaluru', bengaluruurban: 'Bengaluru', bangaloreurban: 'Bengaluru', bengalururural: 'Bengaluru',
  mysore: 'Mysuru', mangalore: 'Mangaluru', hubli: 'Hubballi', hublidharwad: 'Hubballi', belgaum: 'Belagavi',
  gulbarga: 'Kalaburagi', bellary: 'Ballari', shimoga: 'Shivamogga', tumkur: 'Tumakuru', bijapur: 'Vijayapura', hospet: 'Hosapete',
  hyd: 'Hyderabad', hyderbad: 'Hyderabad', secunderbad: 'Secunderabad', rangareddy: 'Ranga Reddy', rangareddi: 'Ranga Reddy',
  medchal: 'Medchal', medchalmalkajgiri: 'Medchal', kukatpally: 'Hyderabad', gachibowli: 'Hyderabad', lbnagar: 'Hyderabad',
  warangalurban: 'Warangal', hanamkonda: 'Hanumakonda', mahbubnagar: 'Mahabubnagar', nalgonda: 'Nalgonda', yadadribhuvanagiri: 'Yadadri Bhuvanagiri',
  vizag: 'Visakhapatnam', vishakhapatnam: 'Visakhapatnam', visakapatnam: 'Visakhapatnam', bezawada: 'Vijayawada',
  ntr: 'NTR District', ntrdistrict: 'NTR District', krishna: 'Krishna District', eastgodavari: 'East Godavari', westgodavari: 'West Godavari',
  cuddapah: 'Kadapa', ysrkadapa: 'Kadapa', ysr: 'Kadapa', anantapuramu: 'Anantapur', anantpur: 'Anantapur', rajamahendravaram: 'Rajahmundry',
  rajamundry: 'Rajahmundry', spsrnellore: 'Nellore', prakasam: 'Prakasam', amaravathi: 'Amaravati',
  bombay: 'Mumbai', poona: 'Pune', pimprichinchwad: 'Pimpri-Chinchwad', pcmc: 'Pimpri-Chinchwad', chhatrapatisambhajinagar: 'Aurangabad',
  sambhajinagar: 'Aurangabad', ahilyanagar: 'Ahmednagar', vasai: 'Vasai-Virar', virar: 'Vasai-Virar', kalyandombivli: 'Kalyan', newmumbai: 'Navi Mumbai',
  madras: 'Chennai', trichy: 'Tiruchirappalli', tiruchy: 'Tiruchirappalli', tuticorin: 'Thoothukudi', tanjore: 'Thanjavur',
  trivandrum: 'Thiruvananthapuram', cochin: 'Kochi', ernakulam: 'Kochi', calicut: 'Kozhikode', trichur: 'Thrissur', alleppey: 'Alappuzha', quilon: 'Kollam', palghat: 'Palakkad',
  baroda: 'Vadodara', newdelhi: 'Delhi', delhincr: 'Delhi', gurgaon: 'Gurugram', allahabad: 'Prayagraj', banaras: 'Varanasi', benares: 'Varanasi',
  calcutta: 'Kolkata', gauhati: 'Guwahati', panjim: 'Panaji', madgaon: 'Margao', vasco: 'Vasco da Gama', pondicherry: 'Puducherry', pondy: 'Puducherry',
  mohalisasnagar: 'Mohali', sasnagar: 'Mohali', dharamsala: 'Dharamshala', bhuvaneswar: 'Bhubaneswar', brahmapur: 'Berhampur'
};
// districts typed as a city (no canonical city of their own)
const DISTRICT_STATE = {
  'Ranga Reddy': 'Telangana', 'Medchal': 'Telangana', 'Yadadri Bhuvanagiri': 'Telangana',
  'NTR District': 'Andhra Pradesh', 'Krishna District': 'Andhra Pradesh', 'East Godavari': 'Andhra Pradesh',
  'West Godavari': 'Andhra Pradesh', 'Prakasam': 'Andhra Pradesh'
};

const CITY_INDEX = new Map(); // key -> {city, state}
for (const [state, cities] of Object.entries(CITIES)) for (const city of cities) CITY_INDEX.set(key(city), { city, state });
for (const [district, state] of Object.entries(DISTRICT_STATE)) CITY_INDEX.set(key(district), { city: district, state });
for (const [alias, city] of Object.entries(CITY_ALIASES)) {
  const hit = CITY_INDEX.get(key(city));
  if (hit) CITY_INDEX.set(alias, hit);
}

const titleCase = v => String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s\-./(])([a-z])/g, (m, p, c) => p + c.toUpperCase());

/**
 * Locate a free-text city. Returns {city, state}: state is null when unrecognised.
 * A state typed into the city box ("MAHARASHTRA") returns that state with city "(state only)".
 */
export function locate(raw) {
  const k = key(raw).replace(/(district|dist|city|urban)$/, '') || key(raw);
  if (!k) return { city: '', state: null };
  const hit = CITY_INDEX.get(k) || CITY_INDEX.get(key(raw));
  if (hit) return { ...hit };
  const state = resolveState(raw);
  if (state) return { city: '(state only)', state };
  return { city: titleCase(raw), state: null };
}

/** Geo for a lead: where the referred partner and the referrer are. */
export function leadGeo(lead) {
  const a = lead?.form_answers || {};
  return { referred: locate(a.referredCity), referrer: locate(a.referrerCity) };
}
