// 리그와 구단 데이터.
//
// ⚠ 출시 전 반드시 교체: 아래 구단 이름은 실제 K리그1 구단입니다. 개발 중 임시로만 사용합니다.
//   구단 이름·엠블럼은 상표이고, 상업적으로 출시하려면 보통 리그/구단과의 라이선스가 필요합니다.
//   출시 전에 이 파일의 name/short 와 아래 LEAGUE.name 을 가상 이름으로 바꾸세요. (이름은 이 파일에서만 정의한다.)
//   이적·계약(7단계)이 들어와도 구단 정보는 이 파일의 구조를 따른다.

export const LEAGUES = {
  k1: { id: 'k1', name: 'K리그1', youthName: 'K리그 U-18', tier: 1, country: 'KOR' },
  k2: { id: 'k2', name: 'K리그2', youthName: 'K리그 U-18', tier: 2, country: 'KOR' },
};
export const LEAGUE = LEAGUES.k1; // 유소년 팀과 기본 리그

/** rating: 프로팀 전력 (유소년 팀은 CAREER_RULES.youthRatingOffset 만큼 낮다), league: 소속 리그 */
export const CLUBS = [
  { id: 'ulsan', name: '울산 HD', short: '울산', rating: 66, league: 'k1' },
  { id: 'jeonbuk', name: '전북 현대', short: '전북', rating: 64, league: 'k1' },
  { id: 'seoul', name: 'FC 서울', short: '서울', rating: 61, league: 'k1' },
  { id: 'pohang', name: '포항 스틸러스', short: '포항', rating: 60, league: 'k1' },
  { id: 'gimcheon', name: '김천 상무', short: '김천', rating: 58, league: 'k1' },
  { id: 'gangwon', name: '강원FC', short: '강원', rating: 57, league: 'k1' },
  { id: 'daejeon', name: '대전 하나 시티즌', short: '대전', rating: 56, league: 'k1' },
  { id: 'suwon', name: '수원FC', short: '수원FC', rating: 55, league: 'k1' },
  { id: 'gwangju', name: '광주FC', short: '광주', rating: 55, league: 'k1' },
  { id: 'jeju', name: '제주 유나이티드', short: '제주', rating: 54, league: 'k1' },
  { id: 'daegu', name: '대구FC', short: '대구', rating: 54, league: 'k1' },
  { id: 'incheon', name: '인천 유나이티드', short: '인천', rating: 53, league: 'k1' },
  { id: 'samsung', name: '수원 삼성 블루윙즈', short: '수원삼성', rating: 50, league: 'k2' },
  { id: 'eland', name: '서울 이랜드', short: '이랜드', rating: 49, league: 'k2' },
  { id: 'busan', name: '부산 아이파크', short: '부산', rating: 49, league: 'k2' },
  { id: 'jeonnam', name: '전남 드래곤즈', short: '전남', rating: 48, league: 'k2' },
  { id: 'seongnam', name: '성남FC', short: '성남', rating: 47, league: 'k2' },
  { id: 'gyeongnam', name: '경남FC', short: '경남', rating: 46, league: 'k2' },
  { id: 'bucheon', name: '부천FC 1995', short: '부천', rating: 46, league: 'k2' },
  { id: 'gimpo', name: '김포FC', short: '김포', rating: 45, league: 'k2' },
  { id: 'asan', name: '충남아산FC', short: '아산', rating: 45, league: 'k2' },
  { id: 'ansan', name: '안산 그리너스', short: '안산', rating: 44, league: 'k2' },
  { id: 'cheonan', name: '천안 시티', short: '천안', rating: 43, league: 'k2' },
  { id: 'cheongju', name: '충북청주FC', short: '청주', rating: 42, league: 'k2' },
];

export const CLUB_BY_ID = Object.fromEntries(CLUBS.map((c) => [c.id, c]));
export const clubsOfLeague = (leagueId) => CLUBS.filter((c) => c.league === leagueId);
