/** 학년: 체육복·명찰 색은 입학년도에 묶여 학년이 올라가도 따라간다 */
export type Grade = {
  grade: number;
  admissionYear: number;
  colorName: string;
  /** 카드·상단 띠 배경색 */
  color: string;
  /** 배경 위 글자·아이콘을 밝게(light) 또는 어둡게(dark) */
  onColor: 'light' | 'dark';
};

export type ClassRoom = {
  grade: number;
  classNo: number;
  department: string;
};

export type Student = {
  id: string;
  /** 출석 번호 */
  number: number;
  name: string;
  /** 웹 관리화면에서 등록한 사진 주소. 아직 등록 전이면 null */
  photoUrl: string | null;
};

export type ClassRoster = ClassRoom & {
  gradeColor: string;
  students: Student[];
};
