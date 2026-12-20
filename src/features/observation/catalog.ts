/**
 * 10초 관찰 기록 코드표.
 *
 * 기준: 학맞통 클라우드.openapi.json
 * - 코드표 조회: GET /api/observation-form → { school_level, domains[], strengths[], intensities[], places[] }
 * - 기록 저장:   POST /api/observations → { student, item_codes, strength_codes, intensity, place, place_other, memo }
 */

export type AreaCode = 'L' | 'E' | 'B' | 'H' | 'F';
export type Category = AreaCode | 'S';

export type ObservationCode = {
  code: string;
  category: Category;
  label: string;
  example: string | null;
};

export type Intensity = 'LOW' | 'MEDIUM' | 'HIGH';
/**
 * 장소 코드. 서버 코드표(GET /api/observation-form)가 주는 목록을 그대로 쓴다.
 * 운동장·화장실·담벼락·강당처럼 서버가 장소를 늘려도 앱을 고치지 않고 보이도록 문자열로 둔다.
 */
export type Place = string;
/** '기타'. 고르면 place_other 에 1~100자로 어디인지 적어야 한다(없으면 서버 422). */
export const OTHER_PLACE = 'OTHER';
export type Option<T extends string> = { code: T; label: string };

/** 화면에서 쓰는 코드표. 서버 응답(ObservationForm)을 api.ts 에서 이 모양으로 바꾼다. */
export type ObservationCatalog = {
  school_level: string;
  codes: ObservationCode[];
  /** 서버가 준 영역 제목 (없으면 AREAS 의 title) */
  areaTitles: Partial<Record<AreaCode, string>>;
  intensities: Option<Intensity>[];
  places: Option<Place>[];
};

/**
 * name: 탭 이름(디자인 4). title: 서버가 영역 제목을 주지 않을 때 쓰는 기본값.
 */
export const AREAS: readonly { code: AreaCode; name: string; title: string }[] = [
  { code: 'L', name: '학습', title: '학습·진로' },
  { code: 'E', name: '정서', title: '정서·심리' },
  { code: 'B', name: '관계', title: '행동·관계' },
  { code: 'H', name: '건강', title: '건강·생활' },
  { code: 'F', name: '가정', title: '가정·환경' },
];

export const STRENGTH = { code: 'S', name: '강점', title: '강점' } as const;

export const DEFAULT_INTENSITIES: Option<Intensity>[] = [
  { code: 'LOW', label: '약' },
  { code: 'MEDIUM', label: '중' },
  { code: 'HIGH', label: '강' },
];

export const DEFAULT_PLACES: Option<Place>[] = [
  { code: 'CLASSROOM', label: '교실' },
  { code: 'HALLWAY', label: '복도' },
  { code: 'CAFETERIA', label: '급식실' },
  { code: 'HEALTH_ROOM', label: '보건실' },
  { code: 'PLAYGROUND', label: '운동장' },
  { code: 'RESTROOM', label: '화장실' },
  { code: 'SCHOOL_WALL', label: '담벼락' },
  { code: 'AUDITORIUM', label: '강당' },
  { code: 'OTHER', label: '기타' },
];

/** 서버 검증 한도 (POST /api/observations) */
export const LIMITS = {
  observationCodes: 40,
  strengthCodes: 4,
  memo: 1000,
  placeOther: 100,
} as const;

/** 서버 코드표를 받기 전에 쓰는 고등학교 코드표. 서버 시드와 같다. */
export const FALLBACK_CATALOG: ObservationCatalog = {
  school_level: 'HIGH',
  areaTitles: {},
  intensities: DEFAULT_INTENSITIES,
  places: DEFAULT_PLACES,
  codes: [
    { code: 'L01', category: 'L', label: '수업 중 졸음', example: '여러 교과에서 거의 매시간 자고 있음' },
    { code: 'L02', category: 'L', label: '과제 미제출', example: '수행평가·실습 과제를 반복해서 내지 않음' },
    { code: 'L03', category: 'L', label: '참여 거부', example: '수업·실습 시간에 아무것도 하지 않음' },
    { code: 'L04', category: 'L', label: '집중 어려움', example: '수업 내내 휴대폰·다른 과목 공부를 함' },
    { code: 'L05', category: 'L', label: '읽기·쓰기 어려움', example: '교재 문장을 이해하지 못하고 서술형을 비워 둠' },
    { code: 'L07', category: 'L', label: '학습 포기 표현', example: '“졸업만 하면 돼요”, 시험 중 바로 잠' },
    { code: 'L08', category: 'L', label: '진로 목표 상실', example: '하고 싶은 것이 없다고 함, 자퇴·전학을 언급함' },
    { code: 'E01', category: 'E', label: '위축·표정 어두움', example: '대화를 피하고 대답이 짧아짐' },
    { code: 'E02', category: 'E', label: '감정 폭발', example: '지도·지적에 격렬하게 반발하거나 자리를 박차고 나감' },
    { code: 'E03', category: 'E', label: '불안·긴장', example: '시험·입시에 대한 극심한 걱정, 과호흡·두통 호소' },
    { code: 'E04', category: 'E', label: '자기비하 말', example: '“난 인생 망했어” 등 반복적 표현' },
    { code: 'E06', category: 'E', label: '감정 기복 큼', example: '시기별로 기분·활동량이 크게 달라짐' },
    { code: 'B01', category: 'B', label: '욕설·비속어', example: '교직원·후배에게 욕설, 혐오 표현 사용' },
    { code: 'B02', category: 'B', label: '신체적 공격', example: '목격된 폭행, 기물 파손' },
    { code: 'B03', category: 'B', label: '또래 고립', example: '학급·실습에서 조를 이루지 못하고 혼자 남음' },
    { code: 'B04', category: 'B', label: '따돌림 피해 의심', example: '금품 갈취·심부름 정황, 특정 학생을 피해 다님' },
    { code: 'B05', category: 'B', label: '규칙 위반 반복', example: '무단 외출, 실습실 안전수칙 미준수 반복' },
    { code: 'B06', category: 'B', label: '수업 방해', example: '교사 지시에 불응하고 수업 분위기를 흐림' },
    { code: 'B08', category: 'B', label: '온라인 갈등', example: 'SNS 문제·부적절한 글·사진 유포 관련 언급' },
    { code: 'B09', category: 'B', label: '흡연·음주 정황', example: '흡연 목격, 음주 후 등교 정황' },
    { code: 'H01', category: 'H', label: '결석·지각 잦음', example: '반복 미인정 결석·지각·조퇴, 학업중단 위험 신호' },
    { code: 'H02', category: 'H', label: '위생 상태', example: '복장·위생이 오랫동안 눈에 띠게 나빠짐' },
    { code: 'H03', category: 'H', label: '급식 거름·과식', example: '오랫동안 급식을 거르거나 체중이 눈에 띄게 변함' },
    { code: 'H04', category: 'H', label: '잦은 보건실 방문', example: '두통·복통으로 주 여러 번 방문' },
    { code: 'H05', category: 'H', label: '피로·수면 부족', example: '새벽 일·게임으로 잠을 거의 자지 못함' },
    { code: 'H07', category: 'H', label: '스마트폰 과의존', example: '수업·실습 중에도 휴대폰을 놓지 못함' },
    { code: 'F02', category: 'F', label: '보호자 연락 어려움', example: '보호자 응답이 없거나 학생이 연락을 막음' },
    { code: 'F04', category: 'F', label: '경제적 어려움 신호', example: '교통비·식비 부족, 실습비·수학여행비 미납' },
    { code: 'F05', category: 'F', label: '과도한 아르바이트', example: '평일 야간 아르바이트로 등교·수업에 영향' },
    { code: 'F06', category: 'F', label: '가족 돌봄 부담', example: '가족 간병·생계 돌봄으로 조퇴·결석 (가족돌봄청소년)' },
    { code: 'S01', category: 'S', label: '친구를 도움', example: '후배·친구의 어려움을 챙김' },
    { code: 'S02', category: 'S', label: '관심·재능 분야', example: '전공 실습·동아리·자격증 등에서 몰입' },
    { code: 'S03', category: 'S', label: '따르는 어른 있음', example: '특정 교직원에게 진로·고민을 이야기함 (누구인지 메모)' },
    { code: 'S04', category: 'S', label: '최근 긍정적 변화', example: '출결·참여·표정이 눈에 띄게 좋아짐' },
  ],
};
