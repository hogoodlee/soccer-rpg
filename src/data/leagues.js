// 리그와 구단 데이터.
//
// ⚠ 출시 전 반드시 교체: 아래 구단 이름은 실제 K리그1 구단입니다. 개발 중 임시로만 사용합니다.
//   구단 이름·엠블럼은 상표이고, 상업적으로 출시하려면 보통 리그/구단과의 라이선스가 필요합니다.
//   출시 전에 이 파일의 name/short 와 아래 LEAGUE.name 을 가상 이름으로 바꾸세요. (이름은 이 파일에서만 정의한다.)
//   이적·계약(7단계)이 들어와도 구단 정보는 이 파일의 구조를 따른다.

export const LEAGUE = { id: 'k1', name: 'K리그1', youthName: 'K리그 U-18', country: 'KOR' };

/** rating: 프로팀 전력 (유소년 팀은 CAREER_RULES.youthRatingOffset 만큼 낮다) */
export const CLUBS = [
  { id: 'ulsan', name: '울산 HD', short: '울산', rating: 66 },
  { id: 'jeonbuk', name: '전북 현대', short: '전북', rating: 64 },
  { id: 'seoul', name: 'FC 서울', short: '서울', rating: 61 },
  { id: 'pohang', name: '포항 스틸러스', short: '포항', rating: 60 },
  { id: 'gimcheon', name: '김천 상무', short: '김천', rating: 58 },
  { id: 'gangwon', name: '강원FC', short: '강원', rating: 57 },
  { id: 'daejeon', name: '대전 하나 시티즌', short: '대전', rating: 56 },
  { id: 'suwon', name: '수원FC', short: '수원FC', rating: 55 },
  { id: 'gwangju', name: '광주FC', short: '광주', rating: 55 },
  { id: 'jeju', name: '제주 유나이티드', short: '제주', rating: 54 },
  { id: 'daegu', name: '대구FC', short: '대구', rating: 54 },
  { id: 'incheon', name: '인천 유나이티드', short: '인천', rating: 53 },
];

export const CLUB_BY_ID = Object.fromEntries(CLUBS.map((c) => [c.id, c]));
