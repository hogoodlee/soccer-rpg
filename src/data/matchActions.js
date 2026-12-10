// 경기 중 선수가 관여하는 상황과 선택지 (기획서 8-2, 8-3)
// 난이도(dc)·확률·평점 수치는 모두 밸런싱 대상이다.
//
// 선택지
//   risk       'low'|'mid'|'high' 위험도 (제시되는 4개 안에 낮은 것과 높은 것이 항상 포함된다)
//   ability    주 능력치 (판정 보정 전체 반영)
//   secondary  보조 능력치 (일부 선택지만, 보정은 ±secondaryCap으로 제한)
//   dc         기본 난이도 (여기에 상대 전력, 포지션, 상황 카드 보정이 더해진다)
// 결과(success/fail)
//   goalProb  득점으로 이어질 확률 (0~1)   goalMul (수비 상황) 상대의 기본 득점률에 곱하는 배수
//   credit    득점했을 때 선수의 기록 ('goal' 득점, 'assist' 도움)
//   rating    경기 평점 가감    gist 선택지 화면에 보여줄 한 줄 요약    text 중계 문구
// 상황 카드(factors): 상황마다 조건 묶음에서 하나씩 뽑는다.
//   adj  선택지별 난이도 보정 (양수일수록 어렵다. 화면에는 반대 부호의 보정 칩으로 보인다.)
// 본문의 {name}, {name이}, {name은}, {name을}, {clock}은 선수 이름·조사·시각으로 바뀐다.

export const OPPONENT_NAMES = [
  '한강 FC', '동해 유나이티드', '금빛 시티', '남산 FC', '푸른 파도 SC',
  '새벽 스포츠', '북악 FC', '은하 유나이티드', '소나무 FC', '청명 시티',
];

/** 국면에 선수가 관여할 확률 (포지션별) */
export const INVOLVEMENT = {
  attack: { FW: 0.55, MF: 0.4, DF: 0.12, GK: 0 },
  defend: { FW: 0.08, MF: 0.3, DF: 0.55, GK: 0.9 }, // GK는 슈팅이 나온 경우에만 적용
};

/** 공격 국면에서 포지션별로 나오는 상황의 가중치 */
export const ATTACK_SITUATIONS = {
  FW: { shoot: 5, dribble: 2.5, pass: 2.5 },
  MF: { pass: 4.5, dribble: 2.5, shoot: 3 },
  DF: { pass: 7, dribble: 3 },
  GK: {},
};

const z = {}; // 보정 없음

/** fit: 포지션 적합성. 1 맞음, 0 보통, -1 어긋남 (보정 크기는 MATCH_RULES.fitBonus) */
export const SITUATIONS = {
  shoot: {
    title: '슈팅 기회',
    fit: { FW: 1, MF: 0, DF: -1, GK: -1 },
    prompts: [
      '{clock} 수비 사이로 공이 흘러옵니다. {name}의 눈앞에 골문이 열렸습니다.',
      '{clock} 동료의 패스가 {name}에게 이어집니다. 슈팅각이 나왔습니다.',
    ],
    factors: [
      {
        id: 'defender',
        choices: [
          { id: 'tight', weight: 3, chip: '수비 밀착', desc: '수비수가 바짝 붙어 있습니다.', adj: { finish: 2, power: 0, layoff: -1, curl: 1, chip: -1, poke: 1, long: 0, header: 1, volley: 2, rebound: 1 } },
          { id: 'normal', weight: 3, chip: '수비 보통', desc: '수비수와 약간 거리가 있습니다.', adj: z },
          { id: 'open', weight: 2, chip: '수비 여유', desc: '수비수가 한 발 늦었습니다.', adj: { finish: -2, power: -1, layoff: 1, curl: -1, chip: 1, poke: -2, long: -1, header: -1, volley: -1, rebound: -2 } },
        ],
      },
      {
        id: 'keeper',
        choices: [
          { id: 'out', weight: 2, chip: '골키퍼 전진', desc: '골키퍼가 앞으로 나와 있습니다.', adj: { finish: -1, power: 2, layoff: -1, curl: 0, chip: -2, poke: 2, long: -1, header: 0, volley: 1, rebound: 1 } },
          { id: 'set', weight: 3, chip: '골키퍼 정위치', desc: '골키퍼가 골문을 지키고 있습니다.', adj: z },
          { id: 'off', weight: 2, chip: '골키퍼 쏠림', desc: '골키퍼가 한쪽으로 쏠려 있습니다.', adj: { finish: -2, power: -1, layoff: 1, curl: -1, chip: 2, poke: -2, long: -1, header: 0, volley: -1, rebound: -1 } },
        ],
      },
    ],
    options: [
      {
        id: 'finish', label: '침착하게 마무리', hint: '구석을 노린다', risk: 'high', ability: 'finishing', secondary: 'composure', dc: 15,
        success: { goalProb: 1, credit: 'goal', rating: 1.2, gist: '득점 확정', text: '{name}의 슈팅이 골망을 흔듭니다!' },
        fail: { goalProb: 0, rating: -0.4, gist: '슈팅 무산', text: '{name}의 슈팅이 골대를 벗어납니다.' },
      },
      {
        id: 'power', label: '강하게 때린다', hint: '쉽게 맞히지만 골키퍼가 막을 수 있다', risk: 'mid', ability: 'shotPower', secondary: 'strength', dc: 11,
        success: { goalProb: 0.6, credit: 'goal', rating: 0.8, gist: '강한 슈팅이 골문으로', text: '{name}이 힘껏 때린 공이 골문으로 향합니다.' },
        fail: { goalProb: 0, rating: -0.3, gist: '수비에 막힘', text: '{name}의 슈팅이 수비수에게 막힙니다.' },
      },
      {
        id: 'layoff', label: '동료에게 내준다', hint: '더 좋은 위치의 동료에게', risk: 'low', ability: 'passing', secondary: 'vision', dc: 10,
        success: { goalProb: 0.45, credit: 'assist', rating: 0.6, gist: '동료의 슈팅 기회', text: '{name}의 패스를 받은 동료가 슈팅합니다.' },
        fail: { goalProb: 0, rating: -0.2, gist: '패스 차단', text: '{name}의 패스가 수비수에게 걸립니다.' },
      },
      {
        id: 'curl', label: '감아 찬다', hint: '골문 구석으로 휘어지게', risk: 'mid', ability: 'shooting', secondary: 'shotPower', dc: 13,
        success: { goalProb: 0.75, credit: 'goal', rating: 1.0, gist: '구석으로 휘어드는 슈팅', text: '{name}의 감아 찬 슈팅이 골문 구석으로 휘어집니다.' },
        fail: { goalProb: 0, rating: -0.3, gist: '슈팅 빗나감', text: '{name}의 감아 찬 슈팅이 골문 옆으로 빠집니다.' },
      },
      {
        id: 'chip', label: '살짝 띄운다', hint: '나온 골키퍼 머리 위로', risk: 'high', ability: 'ballControl', secondary: 'finishing', dc: 14,
        success: { goalProb: 1, credit: 'goal', rating: 1.3, gist: '득점 확정', text: '{name}의 칩슛이 골키퍼 머리 위를 넘어 골망을 흔듭니다!' },
        fail: { goalProb: 0, rating: -0.5, gist: '슈팅 무산', text: '{name}의 칩슛이 골대 위로 넘어갑니다.' },
      },
      {
        id: 'poke', label: '발끝으로 갖다 댄다', hint: '가장 쉽지만 위력이 약하다', risk: 'low', ability: 'positioning', secondary: 'finishing', dc: 10,
        success: { goalProb: 0.35, credit: 'goal', rating: 0.5, gist: '약한 슈팅이 골문으로', text: '{name}이 발끝으로 공을 밀어 넣습니다.' },
        fail: { goalProb: 0, rating: -0.2, gist: '수비가 걷어냄', text: '{name}의 슈팅이 수비수 발에 걸립니다.' },
      },
      {
        id: 'long', label: '중거리 슛', hint: '멀리서 강하게 때린다', risk: 'high', ability: 'shotPower', secondary: 'shooting', dc: 14,
        success: { goalProb: 0.8, credit: 'goal', rating: 1.1, gist: '벼락 같은 중거리 슛', text: '{name}의 중거리 슛이 골문 구석에 꽂힙니다!' },
        fail: { goalProb: 0, rating: -0.3, gist: '슛이 높이 뜸', text: '{name}의 중거리 슛이 골대 위로 날아갑니다.' },
      },
      {
        id: 'header', label: '머리로 돌려놓는다', hint: '날아온 공을 헤딩으로', risk: 'mid', ability: 'heading', secondary: 'jumping', dc: 9,
        success: { goalProb: 0.65, credit: 'goal', rating: 0.9, gist: '헤딩이 골문으로', text: '{name}의 헤딩이 골문을 향해 날아갑니다.' },
        fail: { goalProb: 0, rating: -0.3, gist: '헤딩이 빗나감', text: '{name}의 헤딩이 골대를 벗어납니다.' },
      },
      {
        id: 'volley', label: '발리슛', hint: '공이 떨어지기 전에 때린다', risk: 'high', ability: 'shooting', secondary: 'balance', dc: 13,
        success: { goalProb: 0.85, credit: 'goal', rating: 1.2, gist: '화려한 발리슛', text: '{name}의 발리슛이 그대로 골망을 가릅니다!' },
        fail: { goalProb: 0, rating: -0.4, gist: '슛이 빗나감', text: '{name}의 발리슛이 크게 벗어납니다.' },
      },
      {
        id: 'rebound', label: '쇄도해 밀어 넣는다', hint: '흐른 공을 끝까지 쫓는다', risk: 'low', ability: 'workRate', secondary: 'stamina', dc: 10,
        success: { goalProb: 0.4, credit: 'goal', rating: 0.5, gist: '세컨드볼 슈팅', text: '{name이} 끝까지 쫓아가 흐른 공을 밀어 넣으려 합니다.' },
        fail: { goalProb: 0, rating: -0.2, gist: '한 발 늦음', text: '{name}이 한 발 늦어 공을 놓칩니다.' },
      },
    ],
  },

  dribble: {
    title: '드리블 상황',
    fit: { FW: 1, MF: 0, DF: 0, GK: -1 },
    prompts: [
      '{clock} {name이} 공을 잡았습니다. 앞에 수비수가 버티고 있습니다.',
      '{clock} 측면에서 공을 받은 {name} 앞에 수비수가 다가옵니다.',
    ],
    factors: [
      {
        id: 'space',
        choices: [
          { id: 'tight', weight: 3, chip: '좁은 공간', desc: '공간이 좁습니다.', adj: { takeon: 2, protect: 1, cross: 0, sprint: 2, shield: -1, feint: -1, carry: 2 } },
          { id: 'normal', weight: 3, chip: '공간 보통', desc: '움직일 공간이 어느 정도 있습니다.', adj: z },
          { id: 'open', weight: 2, chip: '열린 공간', desc: '측면이 넓게 열려 있습니다.', adj: { takeon: -1, protect: -1, cross: -2, sprint: -2, shield: 1, feint: 1, carry: -2 } },
        ],
      },
      {
        id: 'marker',
        choices: [
          { id: 'fast', weight: 2, chip: '빠른 수비수', desc: '발 빠른 수비수가 따라붙습니다.', adj: { takeon: 2, protect: 0, cross: 0, sprint: 2, shield: -1, feint: 0, carry: 1 } },
          { id: 'strong', weight: 2, chip: '거친 수비수', desc: '몸싸움이 강한 수비수입니다.', adj: { takeon: 0, protect: 2, cross: 0, sprint: -1, shield: 2, feint: -1, carry: 1 } },
          { id: 'slow', weight: 2, chip: '느린 수비수', desc: '수비수의 발이 무겁습니다.', adj: { takeon: -2, protect: 0, cross: 1, sprint: -2, shield: 0, feint: 1, carry: -1 } },
        ],
      },
    ],
    options: [
      {
        id: 'takeon', label: '정면 돌파', hint: '수비를 제치면 큰 기회가 열린다', risk: 'high', ability: 'dribbling', secondary: 'acceleration', dc: 14,
        success: { goalProb: 0.4, rating: 0.7, gist: '수비를 제치고 박스 진입', text: '{name이} 수비수를 제치고 박스로 파고듭니다.' },
        fail: { goalProb: 0, rating: -0.4, gist: '공을 빼앗김', text: '{name}의 드리블이 끊깁니다.' },
      },
      {
        id: 'protect', label: '공을 지킨다', hint: '안전하게 공격을 이어간다', risk: 'low', ability: 'ballControl', secondary: 'balance', dc: 10,
        success: { goalProb: 0.12, rating: 0.2, gist: '공격을 이어감', text: '{name이} 공을 지키며 공격을 이어갑니다.' },
        fail: { goalProb: 0, rating: -0.2, gist: '공을 흘림', text: '{name이} 공을 흘립니다.' },
      },
      {
        id: 'cross', label: '측면으로 풀어낸다', hint: '크로스로 동료를 노린다', risk: 'mid', ability: 'crossing', secondary: 'vision', dc: 12,
        success: { goalProb: 0.3, credit: 'assist', rating: 0.6, gist: '박스 안으로 크로스', text: '{name}의 크로스가 박스 안으로 날아갑니다.' },
        fail: { goalProb: 0, rating: -0.3, gist: '크로스 차단', text: '{name}의 크로스가 수비수에게 걸립니다.' },
      },
      {
        id: 'sprint', label: '속도로 벗겨낸다', hint: '수비 옆으로 치고 나간다', risk: 'mid', ability: 'pace', secondary: 'acceleration', dc: 12,
        success: { goalProb: 0.4, rating: 0.7, gist: '수비를 따돌리고 질주', text: '{name이} 속도로 수비를 따돌리고 질주합니다.' },
        fail: { goalProb: 0, rating: -0.4, gist: '공이 길게 나감', text: '{name}의 공이 너무 길게 나가 걷어내집니다.' },
      },
      {
        id: 'shield', label: '몸으로 버틴다', hint: '등으로 공을 지키며 동료를 기다린다', risk: 'low', ability: 'strength', secondary: 'balance', dc: 10,
        success: { goalProb: 0.15, rating: 0.3, gist: '시간을 번다', text: '{name이} 몸으로 버티며 동료가 올라올 시간을 법니다.' },
        fail: { goalProb: 0, rating: -0.2, gist: '공을 빼앗김', text: '{name이} 힘에서 밀려 공을 내줍니다.' },
      },
      {
        id: 'feint', label: '턴 동작으로 속인다', hint: '방향을 바꿔 수비를 무너뜨린다', risk: 'high', ability: 'agility', secondary: 'dribbling', dc: 14,
        success: { goalProb: 0.45, rating: 0.9, gist: '수비 무너뜨림', text: '{name이} 날카로운 턴으로 수비수를 따돌립니다.' },
        fail: { goalProb: 0, rating: -0.5, gist: '공을 빼앗김', text: '{name}의 턴 동작이 읽혀 공을 빼앗깁니다.' },
      },
      {
        id: 'carry', label: '공을 몰고 전진', hint: '지치지 않고 길게 운반한다', risk: 'mid', ability: 'dribbling', secondary: 'stamina', dc: 11,
        success: { goalProb: 0.25, rating: 0.5, gist: '공을 몰고 전진', text: '{name이} 공을 몰고 힘차게 전진합니다.' },
        fail: { goalProb: 0, rating: -0.3, gist: '운반 중 공을 빼앗김', text: '{name}이 전진하다 공을 빼앗깁니다.' },
      },
    ],
  },

  pass: {
    title: '패스 선택',
    fit: { FW: 0, MF: 1, DF: 0, GK: 0 },
    prompts: [
      '{clock} {name이} 중원에서 공을 받았습니다. 동료들이 움직이고 있습니다.',
      '{clock} 압박을 벗겨낸 {name} 앞에 패스 길이 열립니다.',
    ],
    factors: [
      {
        id: 'press',
        choices: [
          { id: 'heavy', weight: 3, chip: '강한 압박', desc: '상대가 강하게 압박해 옵니다.', adj: { through: 0, safe: 2, switch: -1, oneTwo: -1, long: -1, hold: 2, onetouch: -1 } },
          { id: 'normal', weight: 2, chip: '압박 보통', desc: '압박은 크지 않습니다.', adj: z },
          { id: 'light', weight: 2, chip: '압박 약함', desc: '상대의 압박이 느슨합니다.', adj: { through: -1, safe: -2, switch: 1, oneTwo: 1, long: 0, hold: -2, onetouch: 1 } },
        ],
      },
      {
        id: 'line',
        choices: [
          { id: 'high', weight: 2, chip: '높은 수비 라인', desc: '상대 수비 라인이 높게 올라와 있습니다.', adj: { through: -2, safe: 0, switch: 1, oneTwo: 0, long: -2, hold: 0, onetouch: 0 } },
          { id: 'mid', weight: 3, chip: '라인 보통', desc: '상대가 라인을 적당히 유지합니다.', adj: z },
          { id: 'deep', weight: 2, chip: '낮은 수비 라인', desc: '상대가 깊이 내려앉았습니다.', adj: { through: 2, safe: 0, switch: -1, oneTwo: -1, long: 2, hold: 0, onetouch: -1 } },
        ],
      },
    ],
    options: [
      {
        id: 'through', label: '찔러주는 패스', hint: '수비 뒷공간을 노린다', risk: 'high', ability: 'vision', secondary: 'passing', dc: 14,
        success: { goalProb: 0.5, credit: 'assist', rating: 0.9, gist: '수비 뒷공간 침투', text: '{name}의 스루패스가 수비 라인을 가릅니다.' },
        fail: { goalProb: 0, rating: -0.3, gist: '패스 가로채임', text: '{name}의 패스가 길게 빠집니다.' },
      },
      {
        id: 'safe', label: '안전한 패스', hint: '공을 지키며 템포를 조절한다', risk: 'low', ability: 'passing', secondary: 'ballControl', dc: 10,
        success: { goalProb: 0.12, rating: 0.1, gist: '공격을 이어감', text: '{name}의 짧은 패스로 공격이 이어집니다.' },
        fail: { goalProb: 0, rating: -0.2, gist: '패스 흐름', text: '{name}의 패스가 흐릅니다.' },
      },
      {
        id: 'switch', label: '반대편으로 전환', hint: '넓게 열린 공간으로', risk: 'mid', ability: 'passing', secondary: 'crossing', dc: 12,
        success: { goalProb: 0.3, credit: 'assist', rating: 0.5, gist: '반대편 측면 전개', text: '{name}의 롱패스가 반대편 측면에 정확히 떨어집니다.' },
        fail: { goalProb: 0, rating: -0.3, gist: '공이 라인 밖으로', text: '{name}의 롱패스가 라인을 벗어납니다.' },
      },
      {
        id: 'oneTwo', label: '원투 패스', hint: '벽 패스로 수비를 통과한다', risk: 'mid', ability: 'passing', secondary: 'agility', dc: 12,
        success: { goalProb: 0.3, credit: 'assist', rating: 0.5, gist: '벽 패스로 침투', text: '{name이} 동료와 주고받으며 수비를 벗겨냅니다.' },
        fail: { goalProb: 0, rating: -0.3, gist: '패스 차단', text: '{name}의 벽 패스가 중간에 끊깁니다.' },
      },
      {
        id: 'long', label: '최전방으로 길게', hint: '단번에 공격수에게 연결한다', risk: 'high', ability: 'crossing', secondary: 'passing', dc: 13,
        success: { goalProb: 0.4, credit: 'assist', rating: 0.7, gist: '최전방 연결', text: '{name}의 롱패스가 최전방 공격수에게 정확히 떨어집니다.' },
        fail: { goalProb: 0, rating: -0.3, gist: '공이 라인 밖으로', text: '{name}의 롱패스가 수비에 걸려 흘러나갑니다.' },
      },
      {
        id: 'hold', label: '템포를 늦춘다', hint: '더 좋은 순간을 기다린다', risk: 'low', ability: 'decisions', secondary: 'composure', dc: 9,
        success: { goalProb: 0.1, rating: 0.1, gist: '공격을 이어감', text: '{name이} 공을 쥐고 템포를 조절합니다.' },
        fail: { goalProb: 0, rating: -0.2, gist: '공을 빼앗김', text: '{name이} 머뭇거리다 공을 빼앗깁니다.' },
      },
      {
        id: 'onetouch', label: '원터치 패스', hint: '공을 잡지 않고 바로 연결', risk: 'mid', ability: 'ballControl', secondary: 'vision', dc: 11,
        success: { goalProb: 0.25, credit: 'assist', rating: 0.5, gist: '빠른 원터치 연결', text: '{name이} 원터치로 공을 이어 줍니다.' },
        fail: { goalProb: 0, rating: -0.3, gist: '터치가 길어짐', text: '{name}의 터치가 길어져 공이 흘러갑니다.' },
      },
    ],
  },

  tackle: {
    title: '수비 상황',
    side: 'defend',
    fit: { FW: -1, MF: 0, DF: 1, GK: -1 },
    prompts: [
      '{clock} 상대의 역습이 시작됩니다. {name} 앞으로 공격수가 달려옵니다.',
      '{clock} 상대가 측면을 돌파해 들어옵니다. {name이} 막아서야 합니다.',
    ],
    factors: [
      {
        id: 'attacker',
        choices: [
          { id: 'fast', weight: 2, chip: '빠른 공격수', desc: '발 빠른 공격수입니다.', adj: { tackle: 2, block: 1, delay: -1, press: 1, body: 2, recover: 2, aerial: -1, clear: 0, track: 2 } },
          { id: 'strong', weight: 2, chip: '힘센 공격수', desc: '몸싸움이 강한 공격수입니다.', adj: { tackle: 1, block: 0, delay: -1, press: 0, body: 2, recover: -1, aerial: 1, clear: 1, track: 0 } },
          { id: 'skilled', weight: 2, chip: '기술 좋은 공격수', desc: '발재간이 좋은 공격수입니다.', adj: { tackle: 2, block: -1, delay: 0, press: -1, body: 1, recover: 1, aerial: -1, clear: 1, track: 1 } },
        ],
      },
      {
        id: 'cover',
        choices: [
          { id: 'covered', weight: 3, chip: '동료 커버', desc: '뒤에서 동료가 커버해 줍니다.', adj: { tackle: -1, block: 0, delay: -2, press: -2, body: -1, recover: -1, aerial: -1, clear: -1, track: -1 } },
          { id: 'alone', weight: 3, chip: '혼자 대응', desc: '혼자서 막아야 합니다.', adj: { tackle: 1, block: 0, delay: 2, press: 1, body: 1, recover: 1, aerial: 1, clear: 1, track: 1 } },
        ],
      },
    ],
    options: [
      {
        id: 'tackle', label: '태클', hint: '성공하면 공을 빼앗고, 실패하면 뚫린다', risk: 'high', ability: 'tackling', secondary: 'strength', dc: 11,
        success: { goalProb: 0, rating: 1.0, gist: '공을 빼앗음', text: '{name이} 정확한 태클로 공을 빼앗습니다.' },
        fail: { goalMul: 1.6, rating: -0.5, gist: '수비가 뚫림', text: '{name}의 태클이 빗나가며 수비가 뚫립니다.' },
      },
      {
        id: 'block', label: '길목 차단', hint: '슈팅 각도를 줄인다', risk: 'mid', ability: 'positioning', secondary: 'tackling', dc: 11,
        success: { goalMul: 0.45, rating: 0.4, gist: '슈팅 각도 차단', text: '{name이} 슈팅 길목을 막아섭니다.' },
        fail: { goalMul: 1.2, rating: -0.3, gist: '위치를 놓침', text: '{name}의 위치가 어긋났습니다.' },
      },
      {
        id: 'delay', label: '시간 끌기', hint: '동료가 돌아올 시간을 번다', risk: 'low', ability: 'decisions', secondary: 'composure', dc: 10,
        success: { goalMul: 0.7, rating: 0.3, gist: '동료가 복귀할 시간을 벎', text: '{name이} 상대를 늦추며 동료가 돌아올 시간을 법니다.' },
        fail: { goalMul: 1.3, rating: -0.3, gist: '한 박자 늦음', text: '{name}의 판단이 한 박자 늦습니다.' },
      },
      {
        id: 'press', label: '압박으로 몰아붙인다', hint: '빠르게 붙어 선택지를 줄인다', risk: 'mid', ability: 'workRate', secondary: 'stamina', dc: 11,
        success: { goalMul: 0.4, rating: 0.5, gist: '공격을 늦춤', text: '{name이} 끈질기게 압박해 공격을 늦춥니다.' },
        fail: { goalMul: 1.3, rating: -0.3, gist: '압박이 뚫림', text: '{name}의 압박이 가볍게 벗겨집니다.' },
      },
      {
        id: 'body', label: '몸싸움으로 밀어낸다', hint: '어깨로 공을 빼앗는다', risk: 'high', ability: 'strength', secondary: 'tackling', dc: 10,
        success: { goalProb: 0, rating: 0.9, gist: '공을 빼앗음', text: '{name이} 몸싸움에서 이겨 공을 빼앗습니다.' },
        fail: { goalMul: 1.5, rating: -0.5, gist: '수비가 뚫림', text: '{name이} 몸싸움에서 밀려 수비가 뚫립니다.' },
      },
      {
        id: 'recover', label: '전속력으로 따라붙는다', hint: '뒤에서 쫓아 공격을 지연시킨다', risk: 'low', ability: 'pace', secondary: 'acceleration', dc: 10,
        success: { goalMul: 0.5, rating: 0.3, gist: '따라잡아 지연', text: '{name이} 전속력으로 따라붙어 공격을 지연시킵니다.' },
        fail: { goalMul: 1.2, rating: -0.3, gist: '따라잡지 못함', text: '{name}이 끝내 따라잡지 못합니다.' },
      },
      {
        id: 'aerial', label: '공중볼을 따낸다', hint: '높이 뜬 공을 먼저 걷어낸다', risk: 'mid', ability: 'heading', secondary: 'jumping', dc: 9,
        success: { goalMul: 0.5, rating: 0.5, gist: '공중볼 경합 승리', text: '{name이} 높이 뜬 공을 머리로 따냅니다.' },
        fail: { goalMul: 1.2, rating: -0.3, gist: '공중볼 경합 패배', text: '{name이} 공중볼 경합에서 밀립니다.' },
      },
      {
        id: 'clear', label: '위험 지역에서 걷어낸다', hint: '일단 멀리 보낸다', risk: 'low', ability: 'heading', secondary: 'strength', dc: 9,
        success: { goalMul: 0.6, rating: 0.3, gist: '위험 지역을 벗어남', text: '{name이} 공을 멀리 걷어냅니다.' },
        fail: { goalMul: 1.2, rating: -0.3, gist: '걷어내기 실패', text: '{name}의 걷어내기가 짧아 다시 공격이 이어집니다.' },
      },
      {
        id: 'track', label: '끝까지 따라가 압박한다', hint: '복귀하며 공격수를 몰아붙인다', risk: 'mid', ability: 'workRate', secondary: 'pace', dc: 8,
        success: { goalMul: 0.55, rating: 0.5, gist: '복귀 수비 성공', text: '{name이} 끝까지 따라붙어 공격을 늦춥니다.' },
        fail: { goalMul: 1.25, rating: -0.3, gist: '복귀가 늦음', text: '{name}의 복귀가 늦어 공간을 내줍니다.' },
      },
    ],
  },

  save: {
    title: '골키퍼 선방',
    side: 'defend',
    fit: { FW: -1, MF: -1, DF: -1, GK: 1 },
    prompts: [
      '{clock} 상대의 슈팅이 골문으로 날아옵니다. {name이} 자리를 잡습니다.',
      '{clock} 박스 안에서 슈팅이 나옵니다! {name이} 반응해야 합니다.',
    ],
    factors: [
      {
        id: 'power',
        choices: [
          { id: 'weak', weight: 2, chip: '약한 슈팅', desc: '힘이 실리지 않은 슈팅입니다.', adj: { dive: -1, react: -3, close: -2, hands: -2, punch: -1, position: -2, quick: -1, clear: -1, sweep: -1, claim: -2, smother: -2 } },
          { id: 'normal', weight: 3, chip: '보통 슈팅', desc: '무난한 세기의 슈팅입니다.', adj: z },
          { id: 'strong', weight: 2, chip: '강한 슈팅', desc: '강하게 휘어 들어옵니다.', adj: { dive: 0, react: 3, close: 2, hands: 2, punch: 1, position: 1, quick: 1, clear: 1, sweep: 1, claim: 2, smother: 2 } },
        ],
      },
      {
        id: 'angle',
        choices: [
          { id: 'corner', weight: 2, chip: '구석 슈팅', desc: '골문 구석을 노린 슈팅입니다.', adj: { dive: 0, react: 2, close: 2, hands: 2, punch: 0, position: 2, quick: 1, clear: 0, sweep: 2, claim: 1, smother: 2 } },
          { id: 'center', weight: 2, chip: '정면 슈팅', desc: '골문 정면으로 향합니다.', adj: { dive: 2, react: -2, close: -1, hands: -2, punch: 1, position: -1, quick: -1, clear: -1, sweep: -1, claim: -1, smother: -1 } },
          { id: 'one', weight: 2, chip: '일대일', desc: '공격수와 단둘이 마주했습니다.', adj: { dive: 2, react: 1, close: -2, hands: 1, punch: 3, position: -1, quick: 1, clear: 1, sweep: -1, claim: 2, smother: -2 } },
        ],
      },
    ],
    options: [
      {
        id: 'dive', label: '몸을 날린다', hint: '구석으로 향하는 공을 쳐낸다', risk: 'mid', ability: 'diving', secondary: 'reflexes', dc: 10,
        success: { goalProb: 0, rating: 1.0, gist: '슈팅을 쳐냄', text: '{name이} 몸을 날려 공을 쳐냅니다!' },
        fail: { goalProb: 1, rating: -0.5, gist: '실점', text: '{name}의 손끝을 지나 공이 골문으로 들어갑니다.' },
      },
      {
        id: 'react', label: '반사적으로 막는다', hint: '가까운 거리의 슈팅에 반응한다', risk: 'low', ability: 'reflexes', secondary: 'agility', dc: 9,
        success: { goalProb: 0, rating: 0.9, gist: '반사 선방', text: '{name이} 반사적으로 공을 막아냅니다!' },
        fail: { goalProb: 0.9, rating: -0.5, gist: '실점 위기', text: '{name이} 반응하지 못합니다. 공이 골문으로 향합니다.' },
      },
      {
        id: 'close', label: '뛰쳐나가 각을 좁힌다', hint: '성공하면 큰 활약, 실패하면 치명적', risk: 'high', ability: 'oneOnOne', secondary: 'diving', dc: 12,
        success: { goalProb: 0, rating: 1.4, gist: '대형 선방', text: '{name이} 달려나와 각도를 좁혀 막아냅니다!' },
        fail: { goalProb: 1, rating: -0.8, gist: '실점', text: '{name이} 나왔지만 공은 옆으로 빠져나가 골문으로 들어갑니다.' },
      },
      {
        id: 'hands', label: '안전하게 잡아낸다', hint: '두 손으로 공을 품는다', risk: 'low', ability: 'handling', secondary: 'reflexes', dc: 10,
        success: { goalProb: 0, rating: 0.7, gist: '공을 잡아냄', text: '{name이} 공을 안정적으로 품에 안습니다.' },
        fail: { goalProb: 0.9, rating: -0.5, gist: '실점 위기', text: '{name}의 손에서 공이 흘러나옵니다.' },
      },
      {
        id: 'punch', label: '펀칭으로 쳐낸다', hint: '위험 지역 밖으로 걷어낸다', risk: 'mid', ability: 'aerial', secondary: 'jumping', dc: 9,
        success: { goalProb: 0, rating: 0.8, gist: '위험 지역 밖으로', text: '{name이} 주먹으로 공을 멀리 쳐냅니다.' },
        fail: { goalProb: 1, rating: -0.5, gist: '실점', text: '{name}의 펀칭이 빗나가 공이 골문으로 들어갑니다.' },
      },
      {
        id: 'position', label: '각도를 미리 잡는다', hint: '위치로 슈팅 코스를 줄인다', risk: 'low', ability: 'positioning', secondary: 'decisions', dc: 9,
        success: { goalProb: 0, rating: 0.5, gist: '코스를 막음', text: '{name이} 자리를 잘 잡아 슈팅이 정면으로 옵니다.' },
        fail: { goalProb: 1, rating: -0.4, gist: '실점', text: '{name}의 위치가 어긋나 슈팅 코스가 열립니다.' },
      },
      {
        id: 'quick', label: '잡아서 곧장 연결한다', hint: '막은 뒤 역습까지 노린다', risk: 'mid', ability: 'kicking', secondary: 'handling', dc: 10,
        success: { goalProb: 0, rating: 0.9, gist: '선방 후 빠른 역습', text: '{name이} 공을 잡자마자 빠르게 던져 역습을 엽니다.' },
        fail: { goalProb: 0.9, rating: -0.5, gist: '실점 위기', text: '{name이} 서두르다 공을 놓칩니다.' },
      },
      {
        id: 'clear', label: '발로 걷어낸다', hint: '위험 지역 밖으로 멀리', risk: 'low', ability: 'kicking', secondary: 'aerial', dc: 10,
        success: { goalProb: 0, rating: 0.6, gist: '위험 지역 밖으로', text: '{name이} 발로 공을 멀리 걷어냅니다.' },
        fail: { goalProb: 0.9, rating: -0.4, gist: '실점 위기', text: '{name}의 걷어내기가 짧아 위기가 이어집니다.' },
      },
      {
        id: 'sweep', label: '뛰어나가 걷어낸다', hint: '스위퍼처럼 앞에서 끊는다', risk: 'high', ability: 'oneOnOne', secondary: 'kicking', dc: 10,
        success: { goalProb: 0, rating: 1.2, gist: '앞에서 차단', text: '{name이} 박스 밖까지 달려나와 공을 걷어냅니다!' },
        fail: { goalProb: 1, rating: -0.7, gist: '실점', text: '{name이} 나왔지만 공을 건드리지 못합니다.' },
      },
      {
        id: 'claim', label: '높은 공을 낚아챈다', hint: '떠오른 공을 잡아낸다', risk: 'mid', ability: 'aerial', secondary: 'handling', dc: 9,
        success: { goalProb: 0, rating: 0.8, gist: '공중볼 처리', text: '{name이} 높이 뜬 공을 낚아챕니다.' },
        fail: { goalProb: 1, rating: -0.5, gist: '실점', text: '{name}이 공을 놓쳐 공이 골문으로 들어갑니다.' },
      },
      {
        id: 'smother', label: '몸을 던져 덮친다', hint: '발밑으로 뛰어들어 막는다', risk: 'high', ability: 'oneOnOne', secondary: 'diving', dc: 10,
        success: { goalProb: 0, rating: 1.2, gist: '일대일 차단', text: '{name이} 몸을 던져 공을 덮칩니다!' },
        fail: { goalProb: 1, rating: -0.7, gist: '실점', text: '{name}이 뛰어들었지만 공이 옆으로 빠져나갑니다.' },
      },
    ],
  },
};
