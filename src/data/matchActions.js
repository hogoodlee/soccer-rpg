// 경기 중 선수가 관여하는 상황과 선택지 (기획서 8-2, 8-3)
// 난이도(dc)·확률·평점 수치는 모두 밸런싱 대상이다.
//
// 선택지의 결과(success/fail):
//   goalProb  득점으로 이어질 확률 (0~1)
//   goalMul   (수비 상황) 상대의 기본 득점률에 곱하는 배수
//   credit    득점했을 때 선수의 기록 ('goal' 득점, 'assist' 도움)
//   rating    경기 평점 가감
// 본문의 {name}, {name이}, {name은}, {name을}은 선수 이름과 조사로 바뀐다.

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

/** 상대 슈팅의 위력: 골키퍼 상황의 난이도 보정 */
export const SHOT_QUALITY = {
  weak: { dcAdj: -2 },
  normal: { dcAdj: 0 },
  strong: { dcAdj: 2 },
};

/** fit: 포지션 적합성. 1이면 이점 굴림, -1이면 불리점 굴림 (기획서 9장) */
export const SITUATIONS = {
  shoot: {
    title: '슈팅 기회',
    fit: { FW: 1, MF: 0, DF: -1, GK: -1 },
    prompts: [
      '{minute}분, 수비 사이로 공이 흘러옵니다. {name}의 눈앞에 골문이 열렸습니다.',
      '{minute}분, 동료의 패스가 {name}에게 이어집니다. 슈팅각이 나왔습니다.',
    ],
    options: [
      {
        id: 'finish', label: '침착하게 마무리', hint: '구석을 노린다. 성공하면 확실한 골', ability: 'finishing', dc: 15,
        success: { goalProb: 1, credit: 'goal', rating: 1.2, text: '{name}의 슈팅이 골망을 흔듭니다!' },
        fail: { goalProb: 0, rating: -0.4, text: '{name}의 슈팅이 골대를 벗어납니다.' },
      },
      {
        id: 'power', label: '강하게 때린다', hint: '쉽게 맞히지만 골키퍼가 막을 수 있다', ability: 'shotPower', dc: 10,
        success: { goalProb: 0.6, credit: 'goal', rating: 0.8, text: '{name}이 힘껏 때린 공이 골문으로 향합니다.' },
        fail: { goalProb: 0, rating: -0.3, text: '{name}의 슈팅이 수비수에게 막힙니다.' },
      },
      {
        id: 'layoff', label: '동료에게 내준다', hint: '더 좋은 위치의 동료에게', ability: 'passing', dc: 9,
        success: { goalProb: 0.45, credit: 'assist', rating: 0.6, text: '{name}의 패스를 받은 동료가 슈팅합니다.' },
        fail: { goalProb: 0, rating: -0.2, text: '{name}의 패스가 수비수에게 걸립니다.' },
      },
    ],
  },

  dribble: {
    title: '드리블 상황',
    fit: { FW: 1, MF: 0, DF: 0, GK: -1 },
    prompts: [
      '{minute}분, {name이} 공을 잡았습니다. 앞에 수비수가 버티고 있습니다.',
      '{minute}분, 측면에서 공을 받은 {name} 앞에 빈 공간이 보입니다.',
    ],
    options: [
      {
        id: 'takeon', label: '정면 돌파', hint: '수비를 제치면 큰 기회가 열린다', ability: 'dribbling', dc: 13,
        success: { goalProb: 0.4, rating: 0.7, text: '{name이} 수비수를 제치고 박스로 파고듭니다.' },
        fail: { goalProb: 0, rating: -0.4, text: '{name}의 드리블이 끊깁니다.' },
      },
      {
        id: 'protect', label: '공을 지킨다', hint: '안전하게 공격을 이어간다', ability: 'ballControl', dc: 9,
        success: { goalProb: 0.12, rating: 0.2, text: '{name이} 공을 지키며 공격을 이어갑니다.' },
        fail: { goalProb: 0, rating: -0.2, text: '{name이} 공을 흘립니다.' },
      },
      {
        id: 'cross', label: '측면으로 풀어낸다', hint: '크로스로 동료를 노린다', ability: 'crossing', dc: 11,
        success: { goalProb: 0.3, credit: 'assist', rating: 0.6, text: '{name}의 크로스가 박스 안으로 날아갑니다.' },
        fail: { goalProb: 0, rating: -0.3, text: '{name}의 크로스가 수비수에게 걸립니다.' },
      },
    ],
  },

  pass: {
    title: '패스 선택',
    fit: { FW: 0, MF: 1, DF: 0, GK: 0 },
    prompts: [
      '{minute}분, {name이} 중원에서 공을 받았습니다. 동료들이 움직이고 있습니다.',
      '{minute}분, 압박을 벗겨낸 {name} 앞에 패스 길이 열립니다.',
    ],
    options: [
      {
        id: 'through', label: '찔러주는 패스', hint: '수비 뒷공간을 노린다', ability: 'vision', dc: 13,
        success: { goalProb: 0.5, credit: 'assist', rating: 0.9, text: '{name}의 스루패스가 수비 라인을 가릅니다.' },
        fail: { goalProb: 0, rating: -0.3, text: '{name}의 패스가 길게 빠집니다.' },
      },
      {
        id: 'safe', label: '안전한 패스', hint: '공을 지키며 템포를 조절한다', ability: 'passing', dc: 8,
        success: { goalProb: 0.12, rating: 0.1, text: '{name}의 짧은 패스로 공격이 이어집니다.' },
        fail: { goalProb: 0, rating: -0.2, text: '{name}의 패스가 흐릅니다.' },
      },
      {
        id: 'switch', label: '반대편으로 전환', hint: '넓게 열린 공간으로', ability: 'passing', dc: 11,
        success: { goalProb: 0.3, credit: 'assist', rating: 0.5, text: '{name}의 롱패스가 반대편 측면에 정확히 떨어집니다.' },
        fail: { goalProb: 0, rating: -0.3, text: '{name}의 롱패스가 라인을 벗어납니다.' },
      },
    ],
  },

  tackle: {
    title: '수비 상황',
    side: 'defend',
    fit: { FW: -1, MF: 0, DF: 1, GK: -1 },
    prompts: [
      '{minute}분, 상대의 역습이 시작됩니다. {name} 앞으로 공격수가 달려옵니다.',
      '{minute}분, 상대가 측면을 돌파해 들어옵니다. {name이} 막아서야 합니다.',
    ],
    options: [
      {
        id: 'tackle', label: '태클', hint: '성공하면 공을 빼앗고, 실패하면 뚫린다', ability: 'tackling', dc: 12,
        success: { goalProb: 0, rating: 0.8, text: '{name이} 정확한 태클로 공을 빼앗습니다.' },
        fail: { goalMul: 1.8, rating: -0.6, text: '{name}의 태클이 빗나가며 수비가 뚫립니다.' },
      },
      {
        id: 'block', label: '길목 차단', hint: '슈팅 각도를 줄인다', ability: 'positioning', dc: 10,
        success: { goalMul: 0.3, rating: 0.4, text: '{name이} 슈팅 길목을 막아섭니다.' },
        fail: { goalMul: 1.2, rating: -0.3, text: '{name}의 위치가 어긋났습니다.' },
      },
      {
        id: 'delay', label: '시간 끌기', hint: '동료가 돌아올 시간을 번다', ability: 'decisions', dc: 9,
        success: { goalMul: 0.6, rating: 0.3, text: '{name이} 상대를 늦추며 동료가 돌아올 시간을 법니다.' },
        fail: { goalMul: 1.3, rating: -0.3, text: '{name}의 판단이 한 박자 늦습니다.' },
      },
    ],
  },

  save: {
    title: '골키퍼 선방',
    side: 'defend',
    fit: { FW: -1, MF: -1, DF: -1, GK: 1 },
    prompts: {
      weak: ['{minute}분, 상대의 힘없는 슈팅이 {name을} 향해 굴러옵니다.'],
      normal: ['{minute}분, 상대의 슈팅이 골문으로 날아옵니다. {name이} 자리를 잡습니다.'],
      strong: ['{minute}분, 박스 안에서 강한 슈팅이 나옵니다! {name이} 반응해야 합니다.'],
    },
    options: [
      {
        id: 'dive', label: '몸을 날린다', hint: '구석으로 향하는 공을 쳐낸다', ability: 'diving', dc: 12,
        success: { goalProb: 0, rating: 1.0, text: '{name이} 몸을 날려 공을 쳐냅니다!' },
        fail: { goalProb: 1, rating: -0.5, text: '{name}의 손끝을 지나 공이 골문으로 들어갑니다.' },
      },
      {
        id: 'react', label: '반사적으로 막는다', hint: '가까운 거리의 슈팅에 반응한다', ability: 'reflexes', dc: 11,
        success: { goalProb: 0, rating: 0.9, text: '{name이} 반사적으로 공을 막아냅니다!' },
        fail: { goalProb: 1, rating: -0.5, text: '{name이} 반응하지 못합니다. 공이 골망을 흔듭니다.' },
      },
      {
        id: 'close', label: '뛰쳐나가 각을 좁힌다', hint: '성공하면 큰 활약, 실패하면 치명적', ability: 'oneOnOne', dc: 14,
        success: { goalProb: 0, rating: 1.4, text: '{name이} 달려나와 각도를 좁혀 막아냅니다!' },
        fail: { goalProb: 1, rating: -0.8, text: '{name이} 나왔지만 공은 옆으로 빠져나갑니다. 골입니다.' },
      },
    ],
  },
};
