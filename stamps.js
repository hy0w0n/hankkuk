// 지역 스탬프 그림: 각 지역의 특색을 64 x 64 크기의 단색 그림으로 직접 그렸다.
// class="f"는 색을 채우는 부분, class="p"는 종이색(비우는 부분), 나머지는 선이다.
const REGION_STAMPS = {
  // 서울: 남산 위의 타워
  11: { short: { ko: '서울', en: 'Seoul', ja: 'ソウル', zh: '首尔' }, art: '<path d="M32 4v12"/><path class="f" d="M28 14h8l2 7H26zM22 23h20l-3 7H25z"/><path d="M30 30v18M34 30v18"/><path class="f" d="M4 58c6-9 16-14 28-14s22 5 28 14z"/>' },
  // 부산: 바다 위 다리
  26: { short: { ko: '부산', en: 'Busan', ja: '釜山', zh: '釜山' }, art: '<path d="M3 40h58M19 12v36M45 12v36"/><path d="M3 34c8-3 14-10 16-22 3 16 23 16 26 0 2 12 8 19 16 22"/><path d="M27 23v17M32 25v15M37 23v17M11 30v10M53 30v10" stroke-width="1.6"/><path d="M4 55c5-5 9-5 14 0s9 5 14 0 9-5 14 0 9 5 14 0"/>' },
  // 대구: 사과
  27: { short: { ko: '대구', en: 'Daegu', ja: '大邱', zh: '大邱' }, art: '<path class="f" d="M32 22c-7-5-22-3-22 13 0 12 9 23 16 23 3 0 4-1.500 6-1.500S35 58 38 58c7 0 16-11 16-23 0-16-15-18-22-13z"/><path d="M32 21c0-6 1-10 5-14"/><path class="f" d="M36 14c3-6 9-8 16-7-2 7-8 10-16 7z"/><path class="p-line" d="M18 32c1-4 3-6 7-7"/>' },
  // 인천: 비행기
  28: { short: { ko: '인천', en: 'Incheon', ja: '仁川', zh: '仁川' }, art: '<path class="f" d="M32 4c3 0 4.500 4 4.500 8v11L59 36v6l-22.500-7v12l7 6v4.500L32 54l-11.500 3.500V53l7-6V35L5 42v-6l22.500-13V12c0-4 1.500-8 4.500-8z"/>' },
  // 광주: 무등산 돌기둥
  29: { short: { ko: '광주', en: 'Gwangju', ja: '光州', zh: '光州' }, art: '<path class="f" d="M7 56V36l5.500-4 5.500 4v20zM20 56V24l5.500-4 5.500 4v32zM33 56V14l5.500-4 5.500 4v42zM46 56V29l5.500-4 5.500 4v27z"/><path d="M3 58h58"/>' },
  // 대전: 과학 도시의 탑과 궤도
  30: { short: { ko: '대전', en: 'Daejeon', ja: '大田', zh: '大田' }, art: '<path class="f" d="M32 3l5 28H27z"/><ellipse class="f" cx="32" cy="35" rx="13" ry="4.500"/><path d="M27 39 20 58M37 39l7 19M32 40v18M12 58h40"/><ellipse cx="32" cy="24" rx="26" ry="8" transform="rotate(-20 32 24)"/><circle class="f" cx="55" cy="13" r="3"/>' },
  // 울산: 고래
  31: { short: { ko: '울산', en: 'Ulsan', ja: '蔚山', zh: '蔚山' }, art: '<path class="f" d="M4 36c0-11 11-17 23-17 13 0 19 7 24 12 1-4-1-8-4-11 4-1 7 1 8 4 2-3 5-3 7-2-1 5-3 8-6 11-2 11-11 18-27 18C13 51 4 46 4 36z"/><circle class="p" cx="15" cy="33" r="2.200"/><path class="p-line" d="M6 40c8 3 15 3 22 0"/><path d="M25 14c0-5-4-7-8-6M25 14c0-5 4-7 8-6"/><path d="M8 59c4-3 8-3 12 0s8 3 12 0 8-3 12 0 8 3 12 0"/>' },
  // 세종: 한글 책
  36: { short: { ko: '세종', en: 'Sejong', ja: '世宗', zh: '世宗' }, art: '<path d="M32 18c-7-6-17-7-27-4v37c10-3 20-2 27 4 7-6 17-7 27-4V14c-10-3-20-2-27 4zM32 18v37"/><path d="M12 27h12v13" stroke-width="4"/><path d="M42 22h8M39 28h14" stroke-width="3.500"/><circle cx="46" cy="37" r="4.500" stroke-width="3.500"/>' },
  // 경기: 성문
  41: { short: { ko: '경기', en: 'Gyeonggi', ja: '京畿', zh: '京畿' }, art: '<path class="f" d="M5 24c8-2 11-8 13-14h28c2 6 5 12 13 14z"/><path d="M14 24v9M24 24v9M40 24v9M50 24v9"/><path class="f" d="M5 58V34h54v24H41V47a9 9 0 0 0-18 0v11z"/><path class="p-line" d="M9 41h10M45 41h10M9 49h8M47 49h8"/>' },
  // 충북: 강 위의 세 봉우리와 정자
  43: { short: { ko: '충북', en: 'Chungbuk', ja: '忠北', zh: '忠北' }, art: '<path class="f" d="M17 48c1-13 7-25 15-25s14 12 15 25zM3 48c1-7 3-11 7-11s6 4 7 11zM48 48c1-9 3-13 7-13s5 5 6 13z"/><path class="f" d="M23 13c4-1 6-3 7-6h4c1 3 3 5 7 6z"/><path d="M27 13v9M37 13v9"/><path d="M4 56c5-4 9-4 14 0s9 4 14 0 9-4 14 0 9 4 14 0"/>' },
  // 충남: 백제의 오층석탑
  44: { short: { ko: '충남', en: 'Chungnam', ja: '忠南', zh: '忠南' }, art: '<path d="M32 3v6"/><path class="f" d="M22 14l3-5h14l3 5zM19 24l3-5h20l3 5zM16 34l3-5h26l3 5zM13 44l3-5h32l3 5zM10 60v-5h44v5z"/><path class="f" d="M26 14h12v5H26zM24 24h16v5H24zM22 34h20v5H22zM18 44h28v11H18z"/><path class="p-line" d="M27 48v7M37 48v7"/>' },
  // 전남: 차밭과 찻잎
  46: { short: { ko: '전남', en: 'Jeonnam', ja: '全南', zh: '全南' }, art: '<path class="f" d="M32 30c-1-10 5-18 17-20 1 11-5 19-17 20zM32 30c0-8-5-14-15-15 0 8 5 14 15 15z"/><path d="M32 30v6"/><path d="M8 42c12-8 36-8 48 0M4 51c14-9 42-9 56 0M4 60c14-9 42-9 56 0" stroke-width="4"/>' },
  // 경북: 별을 보던 돌탑
  47: { short: { ko: '경북', en: 'Gyeongbuk', ja: '慶北', zh: '庆北' }, art: '<path class="f" d="M21 10h22v6l-2 1c-1 14 7 22 8 38H15c1-16 9-24 8-38l-2-1z"/><path class="p" d="M28 28h8v8h-8z"/><path class="p-line" d="M23 23h18M22 41h20M19 48h26"/><path d="M10 59h44"/><path class="f" d="M8 12l1.500 3.500L13 17l-3.500 1.500L8 22l-1.500-3.500L3 17l3.500-1.500zM55 22l1.200 2.800L59 26l-2.800 1.200L55 30l-1.200-2.800L51 26l2.800-1.200z"/>' },
  // 경남: 벚꽃
  48: { short: { ko: '경남', en: 'Gyeongnam', ja: '慶南', zh: '庆南' }, art: [0, 72, 144, 216, 288].map((r) => `<path class="f" transform="rotate(${r} 32 33)" d="M32 30c-9-5-12-16-6-26l6 5 6-5c6 10 3 21-6 26z"/>`).join('') + '<circle class="p" cx="32" cy="33" r="5"/><circle class="f" cx="32" cy="33" r="2"/>' },
  // 제주: 돌하르방
  50: { short: { ko: '제주', en: 'Jeju', ja: '済州', zh: '济州' }, art: '<path class="f" d="M19 17c0-8 6-13 13-13s13 5 13 13h3v5H16v-5z"/><path class="f" d="M20 24h24c2 7 2 12 0 16 5 4 7 11 7 20H13c0-9 2-16 7-20-2-4-2-9 0-16z"/><circle class="p" cx="27" cy="29" r="3"/><circle class="p" cx="37" cy="29" r="3"/><path class="p-line" d="M32 30v5M28 39h8M17 48h13M47 53H34"/>' },
  // 강원: 눈 덮인 산과 소나무
  51: { short: { ko: '강원', en: 'Gangwon', ja: '江原', zh: '江原' }, art: '<path class="f" d="M2 54 25 10l12 21 6-9 19 32z"/><path class="p" d="M25 15l6 11-3 3-3-4-3 4-3-3z"/><path class="p" d="m43 26 5 8-3 2-2-3-2 3-2-3z"/><path class="f" d="M50 38l7 10h-4l6 8H41l6-8h-4z" style="stroke:var(--paper)"/><path d="M3 59h58"/>' },
  // 전북: 비빔밥
  52: { short: { ko: '전북', en: 'Jeonbuk', ja: '全北', zh: '全北' }, art: '<path class="f" d="M5 33h54c0 12-8 20-17 22v4H22v-4C13 53 5 45 5 33z"/><path d="M9 32c2-11 11-18 23-18s21 7 23 18M32 14v6M19 18l5 7M45 18l-5 7"/><circle class="f" cx="32" cy="28" r="6"/><path d="M42 12 58 3M46 15l14-7"/>' }
};
// 2026년 7월에 합쳐진 전남광주통합특별시는 새 코드로 올 수 있어 이름으로 찾는다.
const MERGED_JEONNAM_GWANGJU = { short: { ko: '전남광주', en: 'Jeonnam Gwangju', ja: '全南光州', zh: '全南光州' }, art: REGION_STAMPS[46].art };
// 앞으로 새 지역 코드가 생겨도 빈 도장이 되지 않도록 쓰는 기본 그림
const DEFAULT_ART = '<path class="f" d="M32 4c11 0 19 8 19 18 0 13-19 32-19 32S13 35 13 22C13 12 21 4 32 4z"/><circle class="p" cx="32" cy="22" r="7"/><path d="M16 59h32"/>';

function regionStamp(region, lang) {
  const known = REGION_STAMPS[String(region.code).slice(0, 2)];
  if (known) return { art: known.art, label: known.short[lang] };
  if (/전남광주|Jeonnam|Jeollanam|Gwangju|全南|全羅南|全罗南|光州/i.test(region.name)) {
    return { art: MERGED_JEONNAM_GWANGJU.art, label: MERGED_JEONNAM_GWANGJU.short[lang] };
  }
  return { art: DEFAULT_ART, label: region.name };
}

// 도장 테두리 4종과 잉크 4색(태극기의 빨강·파랑·검정 + 한꾹 초록)을 번갈아 쓴다.
const STAMP_FRAMES = [
  '<circle cx="60" cy="60" r="55"/><circle cx="60" cy="60" r="49" class="thin"/>',
  '<rect x="8" y="8" width="104" height="104" rx="14"/><rect x="14" y="14" width="92" height="92" rx="9" class="thin"/>',
  '<path d="M39 6h42l33 33v42l-33 33H39L6 81V39z"/><path d="M42 13h36l29 29v36l-29 29H42L13 78V42z" class="thin"/>',
  '<circle cx="60" cy="60" r="54" stroke-dasharray="9 5.140"/><circle cx="60" cy="60" r="46" class="thin"/>'
];
const STAMP_INKS = ['red', 'blue', 'green', 'ink'];

// 도장 하나를 SVG 글자로 만든다. 그림은 위에, 지역 이름은 아래에 들어간다.
function stampSvg(region, index, lang) {
  const { art, label } = regionStamp(region, lang);
  const wide = /[^\x00-\x7f]/.test(label);
  const size = Math.min(17, 74 / (label.length * (wide ? 0.95 : 0.58)));
  const safe = label.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<svg viewBox="0 0 120 120" class="stamp-svg ink-${STAMP_INKS[index % 4]}" aria-hidden="true"><g class="stamp-ink"><g class="stamp-frame">${STAMP_FRAMES[(index * 3 + Math.floor(index / 4)) % 4]}</g>`
    + `<g class="stamp-art" transform="translate(33 17) scale(.85)">${art}</g></g>`
    + `<text x="60" y="92" text-anchor="middle" font-size="${size.toFixed(1)}">${safe}</text></svg>`;
}
