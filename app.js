// ============================================================
// 1. 설정
// ============================================================
// 인증키는 이 파일에 쓰지 않는다. 배포할 때 GitHub Actions가 Secrets의 값으로 config.js를 만든다.
// 내 컴퓨터에서는 config.example.js를 복사해 config.js를 만든다. (Encoding, Decoding 키 모두 가능)
const API_KEY = window.TOUR_API_KEY || '';

const API_BASE = 'https://apis.data.go.kr/B551011/';
const PAGE_SIZE = 12;
const FOOD_RADIUS = 2000; // '주변 먹거리' 반경(m)

// ============================================================
// 2. 상태와 저장 (DB 대신 localStorage 사용)
// ============================================================
const $ = (id) => document.getElementById(id);

const saved = loadSaved(); // { lang, likes: [], course: [], visits: [] }

const state = {
  mode: 'list',      // 'list'(지역·유형) | 'search'(키워드) | 'near'(내 주변)
  region: '', type: 'all', keyword: '', sort: 'new',
  position: null,    // { lat, lng }
  page: 1, items: [], total: 0,
  requestNo: 0       // 늦게 도착한 이전 응답을 버리기 위한 번호
};

let regions = [];       // [{ code, name }]
let detailStack = [];   // 상세 창에서 거쳐 온 장소들
let detailRandom = false;
let likesRegion = '';     // 찜 화면에서 고른 지역

function loadSaved() {
  const empty = { lang: 'ko', likes: [], course: [], visits: [] };
  try {
    const data = { ...empty, ...JSON.parse(localStorage.getItem('hankkuk') || '{}') };
    if (!LANGS[data.lang]) data.lang = 'ko';
    for (const name of ['likes', 'course', 'visits']) if (!Array.isArray(data[name])) data[name] = [];
    return data;
  } catch { return empty; }
}

function save() {
  try { localStorage.setItem('hankkuk', JSON.stringify(saved)); return true; }
  catch { return false; }
}

// ============================================================
// 3. 언어
// ============================================================
function t(key, vars = {}) {
  const text = LANGS[saved.lang].text[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? '');
}

function applyLanguage() {
  document.documentElement.lang = LANGS[saved.lang].htmlLang;
  document.querySelectorAll('[data-lang]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.lang === saved.lang));
  });
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll('[data-i18n-label]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nLabel)); });
}

const formatNumber = (n) => Number(n).toLocaleString(LANGS[saved.lang].htmlLang);
const countText = (n) => t(n === 1 ? 'totalOne' : 'total', { n: formatNumber(n) }); // 영어는 1 place, 2 places로 다르다.
const formatDate = (iso) => (iso ? new Date(iso).toLocaleDateString(LANGS[saved.lang].htmlLang) : '-');
const formatDistance = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

// ============================================================
// 4. TourAPI 호출
// ============================================================
class ApiError extends Error {
  constructor(kind, lang) { super(kind); this.kind = kind; this.lang = lang; }
}

// 모든 호출은 이 함수를 거친다. 성공하면 { items, total }을 돌려준다.
async function callApi(name, params, lang = saved.lang) {
  if (!API_KEY.trim()) throw new ApiError('Nokey', lang);

  const query = new URLSearchParams({ MobileOS: 'ETC', MobileApp: 'Hankkuk', _type: 'json', ...params });
  const path = `${LANGS[lang].service}/${name}?${query}`;

  // 같은 요청은 다시 부르지 않는다. (개발계정은 하루 호출 수가 정해져 있음)
  const cached = readCache(path);
  if (cached) return cached;

  // URLSearchParams가 한 번 인코딩하므로, Encoding 키는 먼저 풀어서 이중 인코딩을 막는다.
  let key = API_KEY.trim();
  if (key.includes('%')) key = decodeURIComponent(key);
  query.set('serviceKey', key);

  let response, text;
  try {
    response = await fetch(`${API_BASE}${LANGS[lang].service}/${name}?${query}`);
    text = await response.text();
  } catch { throw new ApiError('Network', lang); }

  let data = null;
  try { data = JSON.parse(text); } catch { /* JSON이 아닌 오류 응답 */ }

  const code = data?.OpenAPI_ServiceResponse?.cmmMsgHeader?.returnReasonCode;
  if (code === '22' || response.status === 429) throw new ApiError('Limit', lang);
  if (['20', '30', '31', '32'].includes(code) || [401, 403].includes(response.status)) throw new ApiError('Auth', lang);

  const body = data?.response?.body;
  if (!response.ok || !body || !/^0+$/.test(data.response.header?.resultCode)) throw new ApiError('Server', lang);

  // 결과가 없으면 items가 빈 문자열, 1건이면 배열이 아닐 수 있어 항상 배열로 맞춘다.
  const result = { items: [].concat(body.items?.item ?? []), total: Number(body.totalCount) || 0 };
  writeCache(path, result);
  return result;
}

function readCache(key) {
  try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
}
function writeCache(key, value) {
  try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장 공간이 차면 캐시 없이 진행 */ }
}

function errorText(error) {
  if (!(error instanceof ApiError)) { console.error(error); return t('errServer'); }
  return t(`err${error.kind}`, { service: LANGS[error.lang].service });
}

// API 응답을 앱에서 쓰는 모양으로 바꾼다.
function toPlace(raw, lang) {
  return {
    id: String(raw.contentid), lang,
    title: raw.title || '',
    addr: [raw.addr1, raw.addr2].filter(Boolean).join(' '),
    tel: raw.tel || '',
    img: (raw.firstimage || raw.firstimage2 || '').replace(/^http:/, 'https:'),
    lat: Number(raw.mapy) || 0, lng: Number(raw.mapx) || 0,
    typeId: Number(raw.contenttypeid) || 0,
    region: String(raw.lDongRegnCd || ''),
    dist: raw.dist ? Number(raw.dist) : null
  };
}

const keyOf = (place) => `${place.lang}:${place.id}`;
const samePlace = (a, b) => keyOf(a) === keyOf(b);
const isIn = (listName, place) => saved[listName].some((p) => samePlace(p, place));
const regionKey = (code) => String(code).slice(0, 2); // 시/도는 법정동 코드 앞 두 자리로 구분

// ============================================================
// 5. 찾기: 지역·유형 필터, 키워드 검색, 내 주변
// ============================================================
async function loadRegions() {
  const lang = saved.lang;
  const { items } = await callApi('ldongCode2', { numOfRows: 50, pageNo: 1, lDongListYn: 'N' });
  if (lang !== saved.lang) return;
  regions = items.map((r) => ({ code: String(r.code), name: r.name }));
  renderRegionOptions();
}

function renderRegionOptions() {
  const select = $('regionSelect');
  select.replaceChildren(new Option(t('wholeCountry'), ''), ...regions.map((r) => new Option(r.name, r.code)));
  select.value = state.region;
}

function regionName(code) {
  if (!code) return t('wholeCountry');
  return regions.find((r) => regionKey(r.code) === regionKey(code))?.name ?? '';
}

function renderTypeChips() {
  const { types, typeNames } = LANGS[saved.lang];
  $('typeChips').replaceChildren(...['all', ...Object.keys(types)].map((type) => {
    const button = make('button', { type: 'button', text: typeNames[type] });
    button.setAttribute('aria-pressed', String(type === state.type));
    button.onclick = () => { state.type = type; renderTypeChips(); search(); };
    return button;
  }));
}

function requestPage(page) {
  const typeId = LANGS[saved.lang].types[state.type];
  const params = { pageNo: page, numOfRows: PAGE_SIZE };

  if (state.mode === 'near') {
    Object.assign(params, {
      mapX: state.position.lng, mapY: state.position.lat, // X가 경도, Y가 위도
      radius: $('radiusSelect').value, arrange: 'E'       // E: 거리순
    });
    if (typeId) params.contentTypeId = typeId;
    return callApi('locationBasedList2', params);
  }

  if (state.region) params.lDongRegnCd = state.region;

  if (state.mode === 'search') {
    params.keyword = state.keyword;
    params.arrange = state.sort === 'name' ? 'A' : 'C';
    if (typeId) params.numOfRows = 100; // 키워드 검색에는 유형 조건이 없어 넉넉히 받아 직접 거른다.
    return callApi('searchKeyword2', params);
  }

  params.arrange = state.sort === 'name' ? 'O' : 'Q'; // O, Q: 대표 사진이 있는 곳만
  if (typeId) params.contentTypeId = typeId;
  return callApi('areaBasedList2', params);
}

async function search(nextPage = false) {
  const requestNo = ++state.requestNo;
  const lang = saved.lang;
  if (!nextPage) { state.page = 1; state.items = []; state.total = 0; showSkeleton(); }
  else state.page += 1;
  $('moreBtn').disabled = true;
  renderResultHead(true);

  try {
    if (!regions.length) await loadRegions();
    const { items, total } = await requestPage(state.page);
    if (requestNo !== state.requestNo) return;

    let places = items.map((raw) => toPlace(raw, lang));
    const typeId = LANGS[lang].types[state.type];
    if (state.mode === 'search' && typeId) places = places.filter((p) => p.typeId === typeId);

    state.items.push(...places);
    state.total = total;
    renderResults();
  } catch (error) {
    if (requestNo !== state.requestNo) return;
    if (nextPage) { state.page -= 1; renderResults(); toast(errorText(error)); return; }
    $('cards').replaceChildren();
    $('moreBtn').hidden = true;
    renderResultHead(false, true);
    showMessage(errorText(error), error.kind === 'Nokey' ? null : () => search());
  }
}

function renderResults() {
  const pageSize = isTypeFilteredSearch() ? 100 : PAGE_SIZE;
  const hasMore = state.page * pageSize < state.total;
  $('cards').replaceChildren(...state.items.map(makeCard));
  $('moreBtn').hidden = !hasMore;
  $('moreBtn').disabled = false;
  renderResultHead(false);

  if (state.items.length) $('message').hidden = true;
  else showMessage(t(hasMore ? 'emptyMore' : state.mode === 'near' ? 'emptyNear' : 'empty'));
}

const isTypeFilteredSearch = () => state.mode === 'search' && state.type !== 'all';

// 카드 목록 위에 지금 보고 있는 곳과 결과 수를 표시
function renderResultHead(loading, failed = false) {
  const near = state.mode === 'near';
  $('resultTitle').textContent = near ? t('nearTitle') : regionName(state.region) || t('wholeCountry');

  const count = isTypeFilteredSearch()
    ? t('shown', { n: formatNumber(state.items.length) })
    : countText(state.total);
  let sub = state.mode === 'search' ? t('searchSub', { q: state.keyword, n: count }) : count;
  if (loading) sub = t('loading');
  if (failed) sub = '';
  $('resultSub').textContent = sub;

  $('nearLabel').textContent = t(near ? 'nearOff' : 'near');
  $('nearBtn').setAttribute('aria-pressed', String(near));
  $('radiusSelect').hidden = !near; // 내 주변에서는 정렬 자리에 반경을 보여 준다.
  $('sortSelect').hidden = near;
}

function showSkeleton() {
  $('message').hidden = true;
  $('moreBtn').hidden = true;
  $('cards').replaceChildren(...Array.from({ length: 8 }, () => make('div', { className: 'card skeleton' })));
}

function showMessage(text, retry) {
  const box = $('message');
  box.replaceChildren(make('p', { text }));
  if (retry) box.append(make('button', { type: 'button', className: 'btn', text: t('retry'), onclick: retry }));
  box.hidden = false;
}

function toggleNear() {
  if (state.mode === 'near') { leaveNear(); search(); return; }
  if (!navigator.geolocation) { toast(t('geoFail')); return; }

  $('nearBtn').disabled = true;
  toast(t('geoWait'));
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      $('nearBtn').disabled = false;
      $('toast').hidden = true;
      state.position = { lat: coords.latitude, lng: coords.longitude };
      state.mode = 'near';
      state.region = ''; $('regionSelect').value = '';
      state.keyword = ''; $('keywordInput').value = '';
      search();
    },
    (error) => {
      $('nearBtn').disabled = false;
      toast(t(error.code === error.PERMISSION_DENIED ? 'geoDenied' : 'geoFail'));
    },
    { timeout: 10000, maximumAge: 60000 }
  );
}

function leaveNear() { state.mode = state.keyword ? 'search' : 'list'; }

// ============================================================
// 6. 랜덤 여행지 뽑기
// ============================================================
async function pickRandom() {
  const lang = saved.lang;
  const type = state.type === 'all' ? 'spot' : state.type; // '전체'일 때는 관광지에서 뽑는다.
  const params = { numOfRows: 1, arrange: 'O', contentTypeId: LANGS[lang].types[type] };
  if (state.region) params.lDongRegnCd = state.region;

  $('randomBtn').disabled = $('detailReroll').disabled = true;
  try {
    // 1) 전체 개수를 알아낸 뒤 2) 그중 한 번째를 무작위로 고른다.
    const { total } = await callApi('areaBasedList2', { ...params, pageNo: 1 });
    if (!total) { toast(t('empty')); return; }
    const pageNo = Math.floor(Math.random() * total) + 1;
    const { items } = await callApi('areaBasedList2', { ...params, pageNo });
    if (!items.length) { toast(t('empty')); return; }
    openDetail(toPlace(items[0], lang), { random: true });
  } catch (error) {
    toast(errorText(error));
  } finally {
    $('randomBtn').disabled = $('detailReroll').disabled = false;
  }
}

// ============================================================
// 7. 찜 · 코스 · 방문 기록 담고 빼기
// ============================================================
function toggleSaved(listName, place) {
  const adding = !isIn(listName, place);

  if (adding) {
    if (listName === 'visits' && !place.region) { toast(t('noRegion')); return false; }
    const { dist, ...copy } = place; // 거리는 그때 위치 기준이라 저장하지 않는다.
    if (listName === 'visits') copy.visitedAt = new Date().toISOString();
    saved[listName].push(copy);
  } else {
    saved[listName] = saved[listName].filter((p) => !samePlace(p, place));
  }

  const ok = save();
  if (!ok) toast(t('saveFail'));
  else if (adding) {
    if (listName === 'likes') toast(t('likedToast'));
    if (listName === 'course') toast(t('courseToast'));
    if (listName === 'visits') toast(t('visitToast', { r: regionName(place.region) }));
  }
  refreshSavedViews();
  return adding;
}

const SAVE_BUTTONS = {
  likes: { icon: 'heart', off: 'like', on: 'liked' },
  course: { icon: 'route', off: 'addCourse', on: 'inCourse' },
  visits: { icon: 'stamp', off: 'visit', on: 'visited' }
};

// 버튼에 data-save, data-key를 달아 두면 어디에 있든 한꺼번에 상태가 맞춰진다.
function makeSaveButton(listName, place) {
  const button = make('button', { type: 'button', className: `btn save save-${listName}` }, [makeIcon(SAVE_BUTTONS[listName].icon), make('span')]);
  button.dataset.save = listName;
  button.dataset.key = keyOf(place);
  button.onclick = () => {
    const added = toggleSaved(listName, place);
    if (listName === 'visits' && added) pressStamp(place);
  };
  updateSaveButton(button);
  return button;
}

function updateSaveButton(button) {
  const { save: listName, key } = button.dataset;
  const on = saved[listName].some((p) => keyOf(p) === key);
  button.lastChild.textContent = t(SAVE_BUTTONS[listName][on ? 'on' : 'off']);
  button.classList.toggle('on', on);
  button.title = on ? t('undo') : '';
}

function refreshSavedViews() {
  document.querySelectorAll('[data-save]').forEach(updateSaveButton);
  document.querySelectorAll('.photo[data-key]').forEach(updatePhotoStamp);
  $('likeCount').textContent = saved.likes.length || '';
  $('courseCount').textContent = saved.course.length || '';
  $('stampCount').textContent = stampedRegions().size || '';
  renderLikes();
  renderCourse();
  renderPassport();
}

function makePageHead(title, sub) {
  return make('div', { className: 'page-head' }, [make('h1', { text: title }), make('p', { text: sub })]);
}

function renderLikes() {
  const view = $('view-likes');
  if (!saved.likes.length) {
    view.replaceChildren(makePageHead(t('likesTitle'), ''), makeEmpty('likesEmpty', 'likesEmptySub'));
    return;
  }

  // 찜한 곳이 있는 지역만 골라 보기 버튼으로 만든다.
  const groups = new Map();
  saved.likes.forEach((p) => groups.set(regionKey(p.region), (groups.get(regionKey(p.region)) || 0) + 1));
  if (!groups.has(likesRegion)) likesRegion = '';

  const chips = [['', saved.likes.length], ...groups].map(([code, count]) => {
    const name = code ? regionName(code) || '-' : t('allRegions');
    const chip = make('button', { type: 'button', onclick: () => { likesRegion = code; renderLikes(); } }, [name, make('b', { text: count })]);
    chip.setAttribute('aria-pressed', String(code === likesRegion));
    return chip;
  });
  const shown = saved.likes.filter((p) => !likesRegion || regionKey(p.region) === likesRegion);

  view.replaceChildren(
    makePageHead(t('likesTitle'), t('likesSub', { n: formatNumber(saved.likes.length) })),
    make('div', { className: 'chips' }, groups.size > 1 ? chips : []),
    make('div', { className: 'cards' }, shown.map(makeCard))
  );
}

// ============================================================
// 8. 당일치기 코스
// ============================================================
function renderCourse() {
  const view = $('view-course');
  const course = saved.course;
  if (!course.length) {
    view.replaceChildren(makePageHead(t('courseTitle'), ''), makeEmpty('courseEmpty', 'courseEmptySub'));
    return;
  }
  view.replaceChildren(
    makePageHead(t('courseTitle'), t('courseSub')),
    make('div', { className: 'course-layout' }, [
      make('ol', { className: 'course' }, course.map(makeStop)),
      makeCourseSummary(course)
    ])
  );
}

function makeStop(place, i, course) {
  const htmlLang = LANGS[place.lang].htmlLang;
  const next = course[i + 1];
  const button = (icon, label, disabled, onclick) => {
    const el = make('button', { type: 'button', className: 'btn btn-icon', disabled, onclick, title: t(label) }, [makeIcon(icon)]);
    el.setAttribute('aria-label', `${place.title} ${t(label)}`);
    return el;
  };
  const row = make('li', {}, [
    make('div', { className: 'stop' }, [
      makePhoto(place),
      make('div', { className: 'stop-info' }, [makeTitleButton(place), make('p', { text: place.addr, lang: htmlLang })]),
      make('div', { className: 'stop-actions' }, [
        button('up', 'up', i === 0, () => moveStop(i, -1)),
        button('down', 'down', !next, () => moveStop(i, 1)),
        button('close', 'remove', false, () => toggleSaved('course', place))
      ])
    ])
  ]);
  if (next && next.lat && place.lat) {
    row.append(make('p', { className: 'leg', text: t('straight', { d: formatDistance(distanceBetween(place, next)) }) }));
  }
  return row;
}

function makeCourseSummary(course) {
  const total = course.slice(1).reduce((sum, p, i) => sum + (p.lat && course[i].lat ? distanceBetween(course[i], p) : 0), 0);
  const facts = make('dl');
  addFact(facts, t('startAt'), course[0].title, LANGS[course[0].lang].htmlLang);
  if (course.length > 1) addFact(facts, t('endAt'), course.at(-1).title, LANGS[course.at(-1).lang].htmlLang);
  addFact(facts, t('stops'), t('stopsN', { n: course.length }));
  if (total) addFact(facts, t('totalDist'), formatDistance(total));

  return make('aside', { className: 'summary' }, [
    make('h2', { text: t('summary') }),
    ...makeRouteMap(course),
    facts,
    make('button', { type: 'button', className: 'btn btn-main', onclick: copyCourse }, [makeIcon('copy'), make('span', { text: t('copy') })]),
    make('button', { type: 'button', className: 'btn', onclick: resetCourse }, [makeIcon('trash'), make('span', { text: t('reset') })])
  ]);
}

// 지도 라이브러리 없이 좌표만으로 장소의 위치 관계를 그린다.
function makeRouteMap(course) {
  const places = course.map((p, i) => ({ ...p, no: i + 1 })).filter((p) => p.lat);
  if (places.length < 2) return [];

  const [width, height, margin] = [320, 200, 30];
  const xs = places.map((p) => p.lng * Math.cos(places[0].lat * Math.PI / 180)); // 위도에 따른 경도 간격 보정
  const ys = places.map((p) => -p.lat);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((width - margin * 2) / (maxX - minX || 1e-9), (height - margin * 2) / (maxY - minY || 1e-9));
  const points = places.map((p, i) => ({
    no: p.no,
    x: width / 2 + (xs[i] - (minX + maxX) / 2) * scale,
    y: height / 2 + (ys[i] - (minY + maxY) / 2) * scale
  }));

  const svg = makeSvg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'route-map', 'aria-hidden': 'true' }, [
    makeSvg('polyline', { points: points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') }),
    ...points.map((p) => {
      const label = makeSvg('text', { y: 5, 'text-anchor': 'middle' });
      label.textContent = p.no;
      return makeSvg('g', { transform: `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})` }, [makeSvg('circle', { r: 13 }), label]);
    })
  ]);
  return [svg, make('p', { className: 'hint', text: t('mapNote') })];
}

function moveStop(index, step) {
  const course = saved.course;
  [course[index], course[index + step]] = [course[index + step], course[index]];
  save();
  renderCourse();
}

function resetCourse() {
  if (!confirm(t('resetAsk'))) return;
  saved.course = [];
  save();
  refreshSavedViews();
}

async function copyCourse() {
  const lines = saved.course.map((p, i) => `${i + 1}. ${p.title}${p.addr ? ` (${p.addr})` : ''}`);
  try {
    await navigator.clipboard.writeText([t('copyHead'), ...lines].join('\n'));
    toast(t('copied'));
  } catch { toast(t('copyFail')); }
}

// 두 좌표 사이의 직선거리(m) - 하버사인 공식
function distanceBetween(a, b) {
  const rad = (deg) => deg * Math.PI / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

// ============================================================
// 9. 스탬프 여권
// ============================================================
const stampedRegions = () => new Set(saved.visits.map((p) => regionKey(p.region)));

function renderPassport() {
  const view = $('view-stamps');
  const head = makePageHead(t('stampsTitle'), t('stampsSub'));
  if (!regions.length) { view.replaceChildren(head); return; }

  view.replaceChildren(head, make('div', { className: 'passport' }, [makeIdPage(), makeStampPage()]));
  if (saved.visits.length) {
    view.append(make('div', { className: 'result-head' }, [make('h2', { text: t('visitedList') }), make('p', { text: countText(saved.visits.length) })]),
      make('div', { className: 'cards' }, [...saved.visits].reverse().map(makeCard)));
  }
}

// 왼쪽 면: 여권의 인적 사항 자리에 여행 기록을 보여 준다.
function makeIdPage() {
  const done = regions.filter((r) => stampedRegions().has(regionKey(r.code))).length;
  const dates = saved.visits.map((p) => p.visitedAt).filter(Boolean).sort();

  const facts = make('dl');
  addFact(facts, t('holder'), t('holderName'));
  addFact(facts, t('regionsDone'), `${done} / ${regions.length}`);
  addFact(facts, t('placesDone'), t('stopsN', { n: saved.visits.length }));
  addFact(facts, t('firstStamp'), formatDate(dates[0]));
  addFact(facts, t('lastStamp'), formatDate(dates.at(-1)));

  const progress = make('progress', { max: regions.length, value: done });
  progress.setAttribute('aria-label', t('regionsDone'));

  const code = `HK<KKUGI<<HANKKUK<${done}OF${regions.length}`;
  return make('div', { className: 'page page-id' }, [
    make('h2', { text: t('passport') }),
    make('div', { className: 'id-photo' }, [makeUse('kkugi')]),
    facts, progress,
    make('p', { className: 'mrz', ariaHidden: 'true' }, [code.padEnd(30, '<'), make('br'), `${String(saved.visits.length).padStart(4, '0')}KKUK`.padEnd(30, '<')])
  ]);
}

// 오른쪽 면: 지역마다 하나씩 도장 자리
function makeStampPage() {
  const stamps = regions.map((region, i) => {
    const count = saved.visits.filter((p) => regionKey(p.region) === regionKey(region.code)).length;
    const button = make('button', { type: 'button', className: count ? 'stamp on' : 'stamp', onclick: () => showRegion(region.code) });
    button.innerHTML = stampSvg(region, i, saved.lang); // stamps.js에 있는 그림만 들어간다.
    button.setAttribute('aria-label', `${region.name}, ${count ? t('visitedN', { n: count }) : t('notVisited')}`);
    button.title = region.name;
    if (count > 1) button.append(make('b', { text: `×${count}` }));
    return button;
  });
  return make('div', { className: 'page page-stamps' }, [make('h2', { text: t('stampPage') }), make('div', { className: 'stamps' }, stamps)]);
}

function showRegion(code) {
  Object.assign(state, { mode: 'list', region: code, keyword: '' });
  $('regionSelect').value = code;
  $('keywordInput').value = '';
  location.hash = '#find';
  search();
}

// 사진 위의 도장: 다녀온 곳이면 그 지역 도장을 붙인다.
function updatePhotoStamp(photo) {
  const visit = saved.visits.find((p) => keyOf(p) === photo.dataset.key);
  photo.querySelector('.photo-stamp')?.remove();
  if (!visit) return;
  const index = regions.findIndex((r) => regionKey(r.code) === regionKey(visit.region));
  if (index < 0) return;
  const mark = make('div', { className: 'photo-stamp' });
  mark.innerHTML = stampSvg(regions[index], index, saved.lang);
  photo.append(mark);
}

// 꾹이가 내려와 상세 사진에 도장을 꾹 찍고 올라가는 동작
function pressStamp(place) {
  const photo = $('detailBody').querySelector('.photo');
  if (!$('detail').open || photo?.dataset.key !== keyOf(place)) return;
  $('detail').scrollTo({ top: 0 });
  photo.classList.remove('pressing');
  photo.querySelector('.press-kkugi')?.remove();
  const kkugi = make('div', { className: 'press-kkugi' }, [makeUse('kkugi')]);
  kkugi.onanimationend = () => { kkugi.remove(); photo.classList.remove('pressing'); };
  photo.append(kkugi);
  photo.classList.add('pressing');
}

// ============================================================
// 10. 상세 창과 주변 먹거리
// ============================================================
function openDetail(place, { random = false, keepStack = false } = {}) {
  if (!keepStack) detailStack = [];
  detailStack.push(place);
  detailRandom = random;
  renderDetail(place);
  if (!$('detail').open) $('detail').showModal();
  $('detail').scrollTop = 0;
}

function renderDetail(place) {
  const htmlLang = LANGS[place.lang].htmlLang;
  $('detailBack').hidden = detailStack.length < 2;
  $('detailReroll').hidden = !detailRandom || detailStack.length > 1;

  const title = make('h2', { id: 'detailTitle', text: place.title, lang: htmlLang });
  const facts = make('dl');
  const overview = make('p', { className: 'overview', text: t('loading') });
  const actions = make('div', { className: 'detail-actions' },
    ['visits', 'likes', 'course'].map((name) => makeSaveButton(name, place)));

  addFact(facts, t('address'), place.addr, htmlLang);
  $('detailBody').replaceChildren(makePhoto(place), make('div', { className: 'detail-text' }, [
    title, actions, facts, makeMapLink(place), overview, makeNearbyFood(place)
  ]));

  loadDetail(place, facts, overview, htmlLang);
}

async function loadDetail(place, facts, overview, htmlLang) {
  try {
    const { items } = await callApi('detailCommon2', { contentId: place.id }, place.lang);
    const info = items[0] || {};
    addFact(facts, t('tel'), plainText(info.tel || place.tel), htmlLang);
    const url = homepageUrl(info.homepage);
    if (url) addFact(facts, t('homepage'), makeLink(url, t('openSite')));
    const text = plainText(info.overview);
    overview.textContent = text || t('noOverview');
    if (text) overview.lang = htmlLang;
  } catch (error) {
    overview.textContent = errorText(error);
  }
}

function addFact(list, name, value, lang) {
  if (!value) return;
  const dd = make('dd', lang ? { lang } : {});
  dd.append(value);
  list.append(make('dt', { text: name }), dd);
}

function makeMapLink(place) {
  // 외국어 이름에는 '(경복궁)'처럼 한글 이름이 함께 적힌 경우가 많아, 있으면 한글로 찾는다.
  const korean = place.title.match(/[(（]([^)）]*[가-힣][^)）]*)[)）]/)?.[1];
  const query = (place.lang !== 'ko' && korean) || place.title.replace(/[[(].*?[\])]/g, '').trim() || place.title;
  return make('a', { className: 'btn btn-naver', href: `https://map.naver.com/p/search/${encodeURIComponent(query)}`, target: '_blank', rel: 'noopener noreferrer' },
    [makeIcon('pin'), make('span', { text: t('mapNaver') })]);
}

function makeNearbyFood(place) {
  const section = make('section', { className: 'food' });
  if (!place.lat) return section;
  const list = make('div', { className: 'food-list' }, [make('p', { className: 'hint', text: t('loading') })]);
  section.append(make('h3', { text: t('foodTitle') }), make('p', { className: 'hint', text: t('foodSub') }), list);
  loadNearbyFood(place, list);
  return section;
}

async function loadNearbyFood(place, list) {
  try {
    const { items } = await callApi('locationBasedList2', {
      mapX: place.lng, mapY: place.lat, radius: FOOD_RADIUS, arrange: 'E',
      contentTypeId: LANGS[place.lang].types.food, numOfRows: 7, pageNo: 1
    }, place.lang);
    const places = items.map((raw) => toPlace(raw, place.lang)).filter((p) => !samePlace(p, place)).slice(0, 6);
    list.replaceChildren(...(places.length ? places.map(makeFoodRow) : [make('p', { className: 'hint', text: t('foodEmpty') })]));
  } catch (error) {
    list.replaceChildren(make('p', { className: 'hint', text: errorText(error) }));
  }
}

function makeFoodRow(place) {
  return make('button', { type: 'button', className: 'food-row', onclick: () => openDetail(place, { keepStack: true }) }, [
    makePhoto(place),
    make('span', { text: place.title, lang: LANGS[place.lang].htmlLang }),
    make('b', { text: place.dist === null ? '' : formatDistance(place.dist) })
  ]);
}

// API 글에는 <br>, <a> 같은 태그가 섞여 있어 글자만 꺼내 쓴다.
function plainText(html) {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(String(html).replace(/<br\s*\/?>/gi, '\n'), 'text/html');
  return doc.body.textContent.trim();
}

function homepageUrl(html) {
  const found = String(html || '').match(/https?:\/\/[^\s"'<>]+/i);
  return found ? found[0].replace(/&amp;/g, '&') : '';
}

// ============================================================
// 11. 화면 조각 만들기
// ============================================================
// 글자는 항상 textContent로 넣어 API 데이터가 HTML로 실행되지 않게 한다.
function make(tag, props = {}, children = []) {
  const el = document.createElement(tag);
  const { text, ...rest } = props;
  if (text !== undefined) el.textContent = text;
  Object.assign(el, rest);
  el.append(...children);
  return el;
}

function makeLink(href, text) {
  return make('a', { href, text, target: '_blank', rel: 'noopener noreferrer' });
}

// SVG 요소는 만드는 방법이 달라 따로 둔다.
function makeSvg(tag, attrs = {}, children = []) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.append(...children);
  return el;
}
const makeUse = (id, className = '') => makeSvg('svg', { class: className, 'aria-hidden': 'true' }, [makeSvg('use', { href: `#${id}` })]);
const makeIcon = (name) => makeUse(`i-${name}`, `icon icon-${name}`);

function makePhoto(place) {
  const box = make('div', { className: 'photo' });
  box.dataset.key = keyOf(place);
  const empty = () => make('div', { className: 'no-photo' }, [makeIcon('image'), make('span', { text: t('noImage') })]);
  if (place.img) box.append(make('img', { alt: '', loading: 'lazy', src: place.img, onerror: (e) => e.target.replaceWith(empty()) }));
  else box.append(empty());
  updatePhotoStamp(box);
  return box;
}

function makeTitleButton(place) {
  return make('button', {
    type: 'button', className: 'title', text: place.title, lang: LANGS[place.lang].htmlLang,
    onclick: () => openDetail(place)
  });
}

function makeCard(place) {
  const { types, typeNames } = LANGS[place.lang];
  const typeKey = Object.keys(types).find((key) => types[key] === place.typeId);
  const type = LANGS[saved.lang].typeNames[typeKey] ?? typeNames[typeKey] ?? '';
  const distance = place.dist ? formatDistance(place.dist) : '';

  const text = make('div', { className: 'card-text' }, [
    make('p', { className: 'card-type' }, [make('span', { text: type }), make('b', { text: distance })]),
    makeTitleButton(place),
    make('p', { className: 'card-addr', text: place.addr, lang: LANGS[place.lang].htmlLang })
  ]);
  return make('article', { className: 'card' }, [
    makePhoto(place), text,
    make('div', { className: 'card-actions' }, [makeSaveButton('likes', place), makeSaveButton('course', place)])
  ]);
}

function makeEmpty(titleKey, subKey) {
  return make('div', { className: 'empty' }, [
    makeUse('kkugi'), make('h2', { text: t(titleKey) }), make('p', { text: t(subKey) }),
    make('a', { className: 'btn btn-main', href: '#find', text: t('goFind') })
  ]);
}

let toastTimer;
function toast(text) {
  const box = $('toast');
  // 상세 창(dialog)이 열려 있으면 그 안에 있어야 가려지지 않는다.
  ($('detail').open ? $('detail') : document.body).append(box);
  box.textContent = text;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 3000);
}

// ============================================================
// 12. 화면 전환과 시작
// ============================================================
function showView() {
  const views = ['find', 'likes', 'course', 'stamps'];
  const current = views.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'find';
  views.forEach((name) => { $(`view-${name}`).hidden = name !== current; });
  document.querySelectorAll('[data-view]').forEach((link) => {
    if (link.dataset.view === current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
}

async function start() {
  if (!(state.type in LANGS[saved.lang].types)) state.type = 'all'; // 언어에 없는 유형(여행코스·교통)은 전체로
  regions = [];
  applyLanguage();
  renderRegionOptions();
  renderTypeChips();
  refreshSavedViews();
  await search();          // 지역 목록도 함께 불러온다.
  renderRegionOptions();
  refreshSavedViews();     // 지역 이름을 알아야 찜·여권을 제대로 그릴 수 있다.
}

$('langs').onclick = (e) => {
  const lang = e.target.closest('[data-lang]')?.dataset.lang;
  if (!lang || lang === saved.lang) return;
  saved.lang = lang;
  save();
  if (state.mode === 'search') { state.mode = 'list'; state.keyword = ''; $('keywordInput').value = ''; } // 검색어는 언어마다 달라 비운다.
  start();
};
$('regionSelect').onchange = (e) => { state.region = e.target.value; leaveNear(); search(); };
$('sortSelect').onchange = (e) => { state.sort = e.target.value; search(); };
$('radiusSelect').onchange = () => search();
$('searchForm').onsubmit = (e) => {
  e.preventDefault();
  state.keyword = $('keywordInput').value.trim();
  state.mode = state.keyword ? 'search' : 'list';
  search();
};
$('nearBtn').onclick = toggleNear;
$('randomBtn').onclick = pickRandom;
$('detailReroll').onclick = pickRandom;
$('moreBtn').onclick = () => search(true);
$('detailClose').onclick = () => $('detail').close();
$('detailBack').onclick = () => { detailStack.pop(); renderDetail(detailStack.at(-1)); $('detail').scrollTop = 0; };
$('detail').onclick = (e) => { if (e.target === $('detail')) $('detail').close(); }; // 바깥을 누르면 닫기
window.onhashchange = () => { if ($('detail').open) $('detail').close(); showView(); };

showView();
start();
