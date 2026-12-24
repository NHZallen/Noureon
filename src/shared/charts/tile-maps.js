// Maps of equal tiles: each region is one square in about its place, so a small one is seen as well as a large one. [code, column, row, name, other names].
// Used by the page and by the server.

const TAIWAN = [
  ['LIE', 0, 0, '連江', 'Lienchiang', '馬祖', 'Matsu'], ['KEE', 4, 0, '基隆', 'Keelung'],
  ['TAO', 2, 1, '桃園', 'Taoyuan'], ['NWT', 3, 1, '新北', 'New Taipei'], ['TPE', 4, 1, '台北', 'Taipei'],
  ['KIN', 0, 2, '金門', 'Kinmen'], ['HSZ', 1, 2, '新竹市', 'Hsinchu City'], ['HSQ', 2, 2, '新竹縣', 'Hsinchu County', '新竹', 'Hsinchu'], ['ILA', 4, 2, '宜蘭', 'Yilan'],
  ['MIA', 2, 3, '苗栗', 'Miaoli'], ['TXG', 3, 3, '台中', 'Taichung'],
  ['CHA', 2, 4, '彰化', 'Changhua'], ['NAN', 3, 4, '南投', 'Nantou'], ['HUA', 4, 4, '花蓮', 'Hualien'],
  ['PEN', 0, 5, '澎湖', 'Penghu'], ['YUN', 2, 5, '雲林', 'Yunlin'], ['CYI', 3, 5, '嘉義市', 'Chiayi City'],
  ['TNN', 2, 6, '台南', 'Tainan'], ['CYQ', 3, 6, '嘉義縣', 'Chiayi County', '嘉義', 'Chiayi'], ['TTT', 4, 6, '台東', 'Taitung'],
  ['KHH', 2, 7, '高雄', 'Kaohsiung'], ['PIF', 3, 7, '屏東', 'Pingtung']
];

const US = [
  ['AK', 0, 0, 'Alaska'], ['ME', 10, 0, 'Maine'],
  ['VT', 9, 1, 'Vermont'], ['NH', 10, 1, 'New Hampshire'],
  ['WA', 0, 2, 'Washington'], ['ID', 1, 2, 'Idaho'], ['MT', 2, 2, 'Montana'], ['ND', 3, 2, 'North Dakota'], ['MN', 4, 2, 'Minnesota'], ['IL', 5, 2, 'Illinois'], ['WI', 6, 2, 'Wisconsin'], ['MI', 7, 2, 'Michigan'], ['NY', 8, 2, 'New York'], ['RI', 9, 2, 'Rhode Island'], ['MA', 10, 2, 'Massachusetts'],
  ['OR', 0, 3, 'Oregon'], ['NV', 1, 3, 'Nevada'], ['WY', 2, 3, 'Wyoming'], ['SD', 3, 3, 'South Dakota'], ['IA', 4, 3, 'Iowa'], ['IN', 5, 3, 'Indiana'], ['OH', 6, 3, 'Ohio'], ['PA', 7, 3, 'Pennsylvania'], ['NJ', 8, 3, 'New Jersey'], ['CT', 9, 3, 'Connecticut'],
  ['CA', 0, 4, 'California'], ['UT', 1, 4, 'Utah'], ['CO', 2, 4, 'Colorado'], ['NE', 3, 4, 'Nebraska'], ['MO', 4, 4, 'Missouri'], ['KY', 5, 4, 'Kentucky'], ['WV', 6, 4, 'West Virginia'], ['VA', 7, 4, 'Virginia'], ['MD', 8, 4, 'Maryland'], ['DE', 9, 4, 'Delaware'],
  ['AZ', 1, 5, 'Arizona'], ['NM', 2, 5, 'New Mexico'], ['KS', 3, 5, 'Kansas'], ['AR', 4, 5, 'Arkansas'], ['TN', 5, 5, 'Tennessee'], ['NC', 6, 5, 'North Carolina'], ['SC', 7, 5, 'South Carolina'], ['DC', 8, 5, 'District of Columbia', 'Washington DC'],
  ['OK', 3, 6, 'Oklahoma'], ['LA', 4, 6, 'Louisiana'], ['MS', 5, 6, 'Mississippi'], ['AL', 6, 6, 'Alabama'], ['GA', 7, 6, 'Georgia'],
  ['HI', 0, 7, 'Hawaii'], ['TX', 3, 7, 'Texas'], ['FL', 8, 7, 'Florida']
];

const FRANCE = [
  ['HDF', 2, 0, 'Hauts-de-France'], ['NOR', 1, 1, 'Normandie', 'Normandy'], ['IDF', 2, 1, 'Île-de-France'], ['GES', 3, 1, 'Grand Est'],
  ['BRE', 0, 2, 'Bretagne', 'Brittany'], ['PDL', 1, 2, 'Pays de la Loire'], ['CVL', 2, 2, 'Centre-Val de Loire'], ['BFC', 3, 2, 'Bourgogne-Franche-Comté'],
  ['NAQ', 1, 3, 'Nouvelle-Aquitaine'], ['ARA', 3, 3, 'Auvergne-Rhône-Alpes'], ['OCC', 2, 4, 'Occitanie'], ['PAC', 3, 4, 'Provence-Alpes-Côte d’Azur', 'PACA'], ['COR', 4, 5, 'Corse', 'Corsica']
];

const SPAIN = [
  ['GA', 0, 0, 'Galicia'], ['AS', 1, 0, 'Asturias', 'Principado de Asturias'], ['CB', 2, 0, 'Cantabria'], ['PV', 3, 0, 'País Vasco', 'Euskadi', 'Basque Country'], ['NC', 4, 0, 'Navarra', 'Navarre'],
  ['CL', 1, 1, 'Castilla y León'], ['RI', 3, 1, 'La Rioja'], ['AR', 4, 1, 'Aragón'], ['CT', 5, 1, 'Cataluña', 'Catalunya', 'Catalonia'],
  ['EX', 1, 2, 'Extremadura'], ['MD', 2, 2, 'Madrid', 'Comunidad de Madrid'], ['CM', 3, 2, 'Castilla-La Mancha'], ['VC', 4, 2, 'Comunidad Valenciana', 'Valencia'], ['IB', 6, 2, 'Islas Baleares', 'Baleares', 'Illes Balears'],
  ['AN', 2, 3, 'Andalucía', 'Andalusia'], ['MC', 3, 3, 'Región de Murcia', 'Murcia'], ['CE', 1, 4, 'Ceuta'], ['ML', 3, 4, 'Melilla'], ['CN', 0, 5, 'Canarias', 'Canary Islands']
];

// The federal districts.
const RUSSIA = [
  ['СЗ', 0, 0, 'Северо-Западный', 'Northwestern'], ['УР', 2, 0, 'Уральский', 'Ural'], ['СИ', 3, 0, 'Сибирский', 'Siberian'], ['ДВ', 4, 0, 'Дальневосточный', 'Far Eastern'],
  ['ЦЕ', 0, 1, 'Центральный', 'Central'], ['ПР', 1, 1, 'Приволжский', 'Volga'], ['ЮЖ', 0, 2, 'Южный', 'Southern'], ['СК', 1, 2, 'Северо-Кавказский', 'North Caucasian']
];

// `short`: the tiles are too small for a name and show the code.
const MAPS = { taiwan: { tiles: TAIWAN }, us: { tiles: US, short: true }, france: { tiles: FRANCE, short: true }, spain: { tiles: SPAIN, short: true }, russia: { tiles: RUSSIA, short: true } };
const NAMES_OF_MAPS = { tw: 'taiwan', 台灣: 'taiwan', 臺灣: 'taiwan', usa: 'us', 'united states': 'us', fr: 'france', es: 'spain', españa: 'spain', ru: 'russia', россия: 'russia' };

export const TILE_MAP_NAMES = Object.freeze(Object.keys(MAPS));

const plain = (name) => String(name ?? '').normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase().replace(/臺/g, '台').replace(/[’'.\s-]+/g, '').replace(/федеральны[йи]округ$/, '');
// 台北市 is 台北, but 新竹市 and 新竹縣 are two places.
const withoutKind = (name) => name.replace(/[市縣县]$/, '').replace(/(?:city|county|state)$/, '');

export function findTileMap(name) {
  const key = String(name ?? '').trim().toLowerCase();
  return MAPS[NAMES_OF_MAPS[key] || key] || null;
}

/** The tile a model means by a name: { code, col, row, name }, or null. */
export function findTile(map, name) {
  const wanted = plain(name);
  if (!wanted) return null;
  const search = (want) => map.tiles.find(([code, , , ...names]) => plain(code) === want || names.some((each) => plain(each) === want));
  const found = search(wanted) || search(withoutKind(wanted));
  return found ? { code: found[0], col: found[1], row: found[2], name: found[3] } : null;
}

export const allTiles = (map) => map.tiles.map(([code, col, row, name]) => ({ code, col, row, name }));
