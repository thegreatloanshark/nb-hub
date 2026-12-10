// Data for the Pan India leads map (dashboard). The state outlines come from
// /assets/india-states.svg (MapSVG India map, CC BY 4.0), drawn in a Mercator projection.
// Cities use the canonical names produced by lib/india-geo.js on the server.

export const MAP_CREDIT = 'Map: MapSVG (mapsvg.com), CC BY 4.0';

// SVG path ids per state. The source map predates 2019-2020: Ladakh is drawn inside
// Jammu and Kashmir, and Dadra and Nagar Haveli / Daman and Diu are separate shapes.
export const STATE_SHAPES = {
  'Andaman and Nicobar Islands': ['an'], 'Andhra Pradesh': ['ap'], 'Arunachal Pradesh': ['ar'], 'Assam': ['as'],
  'Bihar': ['br'], 'Chandigarh': ['ch'], 'Chhattisgarh': ['ct'], 'Dadra and Nagar Haveli and Daman and Diu': ['dn', 'dd'],
  'Delhi': ['dl'], 'Goa': ['ga'], 'Gujarat': ['gj'], 'Haryana': ['hr'], 'Himachal Pradesh': ['hp'],
  'Jammu and Kashmir': ['jk'], 'Ladakh': ['jk'], 'Jharkhand': ['jh'], 'Karnataka': ['ka'], 'Kerala': ['kl'],
  'Lakshadweep': ['ld'], 'Madhya Pradesh': ['mp'], 'Maharashtra': ['mh'], 'Manipur': ['mn'], 'Meghalaya': ['ml'],
  'Mizoram': ['mz'], 'Nagaland': ['nl'], 'Odisha': ['or'], 'Puducherry': ['py'], 'Punjab': ['pb'], 'Rajasthan': ['rj'],
  'Sikkim': ['sk'], 'Tamil Nadu': ['tn'], 'Telangana': ['tg'], 'Tripura': ['tr'], 'Uttar Pradesh': ['up'],
  'Uttarakhand': ['ut'], 'West Bengal': ['wb']
};

// Mercator fit to the SVG (viewBox 0 0 612 696), checked against state extents (error < 2px).
const K = 20.9262, X0 = -1426.81, Y0 = 836.82;
export function project([lat, lon]) {
  const m = Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI / 180) / 2)) * 180 / Math.PI;
  return [K * lon + X0, Y0 - K * m];
}

// [lat, lon] of canonical cities / districts (approximate centres).
export const CITY_COORDS = {
  // Andhra Pradesh
  'Visakhapatnam': [17.69, 83.22], 'Vijayawada': [16.51, 80.65], 'Guntur': [16.31, 80.44], 'Nellore': [14.44, 79.99],
  'Kurnool': [15.83, 78.04], 'Tirupati': [13.63, 79.42], 'Rajahmundry': [17.00, 81.80], 'Anantapur': [14.68, 77.60],
  'Kadapa': [14.47, 78.82], 'Kakinada': [16.99, 82.25], 'Eluru': [16.71, 81.10], 'Ongole': [15.50, 80.05],
  'Chittoor': [13.22, 79.10], 'Srikakulam': [18.30, 83.90], 'Vizianagaram': [18.11, 83.40], 'Machilipatnam': [16.19, 81.14],
  'Tenali': [16.24, 80.64], 'Nandyal': [15.48, 78.48], 'Bhimavaram': [16.54, 81.52], 'Amaravati': [16.51, 80.52],
  'Proddatur': [14.75, 78.55], 'Hindupur': [13.83, 77.49], 'NTR District': [16.62, 80.62], 'Krishna District': [16.30, 81.00],
  'East Godavari': [17.10, 81.95], 'West Godavari': [16.75, 81.35], 'Prakasam': [15.50, 79.60],
  // Telangana
  'Hyderabad': [17.39, 78.49], 'Secunderabad': [17.44, 78.50], 'Warangal': [17.97, 79.59], 'Hanumakonda': [18.01, 79.56],
  'Karimnagar': [18.44, 79.13], 'Nizamabad': [18.67, 78.09], 'Khammam': [17.25, 80.15], 'Mahabubnagar': [16.74, 77.99],
  'Nalgonda': [17.05, 79.27], 'Adilabad': [19.66, 78.53], 'Siddipet': [18.10, 78.85], 'Sangareddy': [17.62, 78.08],
  'Medak': [18.05, 78.26], 'Suryapet': [17.14, 79.62], 'Ramagundam': [18.80, 79.45], 'Miryalaguda': [16.87, 79.56],
  'Ranga Reddy': [17.25, 78.20], 'Medchal': [17.63, 78.48], 'Yadadri Bhuvanagiri': [17.51, 78.89],
  // Karnataka
  'Bengaluru': [12.97, 77.59], 'Mysuru': [12.30, 76.64], 'Mangaluru': [12.91, 74.86], 'Hubballi': [15.36, 75.12],
  'Dharwad': [15.46, 75.01], 'Belagavi': [15.85, 74.50], 'Kalaburagi': [17.33, 76.83], 'Ballari': [15.14, 76.92],
  'Shivamogga': [13.93, 75.57], 'Tumakuru': [13.34, 77.10], 'Davanagere': [14.46, 75.92], 'Bidar': [17.91, 77.52],
  'Raichur': [16.21, 77.36], 'Hassan': [13.01, 76.10], 'Udupi': [13.34, 74.75], 'Vijayapura': [16.83, 75.71],
  'Hosapete': [15.27, 76.39], 'Chitradurga': [14.23, 76.40],
  // Maharashtra
  'Mumbai': [19.08, 72.88], 'Navi Mumbai': [19.03, 73.03], 'Thane': [19.22, 72.98], 'Kalyan': [19.24, 73.13],
  'Vasai-Virar': [19.39, 72.84], 'Pune': [18.52, 73.86], 'Pimpri-Chinchwad': [18.63, 73.80], 'Nagpur': [21.15, 79.09],
  'Nashik': [20.00, 73.79], 'Aurangabad': [19.88, 75.34], 'Solapur': [17.66, 75.91], 'Kolhapur': [16.70, 74.24],
  'Amravati': [20.93, 77.75], 'Satara': [17.68, 74.02], 'Sangli': [16.85, 74.58], 'Latur': [18.40, 76.56],
  'Nanded': [19.14, 77.32], 'Jalgaon': [21.00, 75.56], 'Ahmednagar': [19.09, 74.74], 'Akola': [20.71, 77.00],
  'Dhule': [20.90, 74.77], 'Panvel': [18.99, 73.12],
  // Tamil Nadu
  'Chennai': [13.08, 80.27], 'Coimbatore': [11.02, 76.96], 'Madurai': [9.93, 78.12], 'Tiruchirappalli': [10.79, 78.70],
  'Salem': [11.66, 78.15], 'Erode': [11.34, 77.72], 'Tirunelveli': [8.71, 77.76], 'Vellore': [12.92, 79.13],
  'Thanjavur': [10.79, 79.14], 'Tiruppur': [11.11, 77.34], 'Hosur': [12.74, 77.83], 'Thoothukudi': [8.76, 78.13],
  // Kerala
  'Thiruvananthapuram': [8.52, 76.94], 'Kochi': [9.93, 76.27], 'Kozhikode': [11.26, 75.78], 'Thrissur': [10.53, 76.21],
  'Kollam': [8.89, 76.61], 'Alappuzha': [9.50, 76.34], 'Palakkad': [10.79, 76.65], 'Kannur': [11.87, 75.37],
  'Kottayam': [9.59, 76.52], 'Malappuram': [11.07, 76.07],
  // Gujarat
  'Ahmedabad': [23.02, 72.57], 'Surat': [21.17, 72.83], 'Vadodara': [22.31, 73.18], 'Rajkot': [22.30, 70.80],
  'Bhavnagar': [21.76, 72.15], 'Jamnagar': [22.47, 70.06], 'Gandhinagar': [23.22, 72.65], 'Junagadh': [21.52, 70.46],
  'Anand': [22.56, 72.95],
  // Rajasthan
  'Jaipur': [26.91, 75.79], 'Jodhpur': [26.24, 73.02], 'Udaipur': [24.59, 73.71], 'Kota': [25.21, 75.86],
  'Ajmer': [26.45, 74.64], 'Bikaner': [28.02, 73.31], 'Bhilwara': [25.35, 74.63], 'Bharatpur': [27.22, 77.49],
  'Alwar': [27.55, 76.63], 'Sikar': [27.61, 75.14],
  // Uttar Pradesh
  'Lucknow': [26.85, 80.95], 'Kanpur': [26.45, 80.33], 'Agra': [27.18, 78.01], 'Varanasi': [25.32, 82.97],
  'Prayagraj': [25.44, 81.85], 'Ghaziabad': [28.67, 77.45], 'Noida': [28.54, 77.39], 'Greater Noida': [28.47, 77.50],
  'Meerut': [28.98, 77.71], 'Aligarh': [27.88, 78.08], 'Bareilly': [28.37, 79.43], 'Moradabad': [28.84, 78.77],
  'Gorakhpur': [26.76, 83.37], 'Jhansi': [25.45, 78.57], 'Mathura': [27.49, 77.67], 'Firozabad': [27.15, 78.40],
  'Ayodhya': [26.80, 82.20],
  // North
  'Delhi': [28.65, 77.20], 'Gurugram': [28.46, 77.03], 'Faridabad': [28.41, 77.32], 'Karnal': [29.69, 76.99],
  'Rohtak': [28.90, 76.61], 'Sonipat': [28.99, 77.02], 'Panipat': [29.39, 76.97], 'Yamunanagar': [30.13, 77.27],
  'Hisar': [29.15, 75.72], 'Ambala': [30.38, 76.78], 'Ludhiana': [30.90, 75.86], 'Amritsar': [31.63, 74.87],
  'Jalandhar': [31.33, 75.58], 'Patiala': [30.34, 76.39], 'Bathinda': [30.21, 74.95], 'Mohali': [30.70, 76.72],
  'Chandigarh': [30.73, 76.78], 'Shimla': [31.10, 77.17], 'Dharamshala': [32.22, 76.32], 'Mandi': [31.71, 76.93],
  'Solan': [30.91, 77.10], 'Dehradun': [30.32, 78.03], 'Haridwar': [29.95, 78.16], 'Haldwani': [29.22, 79.51],
  'Rishikesh': [30.09, 78.27], 'Roorkee': [29.85, 77.89], 'Jammu': [32.73, 74.86], 'Srinagar': [34.08, 74.80],
  // Central & East
  'Bhopal': [23.26, 77.41], 'Indore': [22.72, 75.86], 'Gwalior': [26.22, 78.18], 'Jabalpur': [23.18, 79.99],
  'Ujjain': [23.18, 75.78], 'Sagar': [23.84, 78.74], 'Raipur': [21.25, 81.63], 'Bhilai': [21.21, 81.38],
  'Bilaspur': [22.08, 82.15], 'Durg': [21.19, 81.28], 'Korba': [22.36, 82.75], 'Patna': [25.59, 85.14],
  'Gaya': [24.79, 85.00], 'Bhagalpur': [25.24, 86.98], 'Muzaffarpur': [26.12, 85.39], 'Darbhanga': [26.15, 85.90],
  'Ranchi': [23.34, 85.31], 'Jamshedpur': [22.80, 86.20], 'Dhanbad': [23.80, 86.43], 'Bokaro': [23.67, 86.15],
  'Bhubaneswar': [20.30, 85.82], 'Cuttack': [20.46, 85.88], 'Rourkela': [22.26, 84.85], 'Berhampur': [19.31, 84.79],
  'Sambalpur': [21.47, 83.97], 'Puri': [19.81, 85.83], 'Kolkata': [22.57, 88.36], 'Howrah': [22.59, 88.26],
  'Durgapur': [23.52, 87.31], 'Asansol': [23.68, 86.98], 'Siliguri': [26.73, 88.40],
  // North East
  'Guwahati': [26.14, 91.74], 'Dibrugarh': [27.47, 94.91], 'Silchar': [24.83, 92.78], 'Jorhat': [26.75, 94.20],
  'Agartala': [23.83, 91.28], 'Aizawl': [23.73, 92.72], 'Gangtok': [27.33, 88.61], 'Imphal': [24.82, 93.94],
  'Kohima': [25.67, 94.11], 'Dimapur': [25.91, 93.73], 'Shillong': [25.58, 91.89], 'Itanagar': [27.08, 93.61],
  // West coast & UTs
  'Panaji': [15.49, 73.83], 'Margao': [15.28, 73.96], 'Vasco da Gama': [15.40, 73.81], 'Mapusa': [15.59, 73.81],
  'Puducherry': [11.94, 79.81]
};
