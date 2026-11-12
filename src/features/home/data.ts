import type { StudentRef } from '@/features/students/student';

/** 시연용 데이터 (실제로는 서버에서 받음) */
export const MY_CLASSES = ['1학년 2반', '2학년 3반', '2학년 4반'] as const;

export const RECENT_STUDENTS: readonly StudentRef[] = [
  { id: 's1', name: '김○○', grade: 2, classNo: 3, number: 12, uniform: '#1B7A64' },
  { id: 's2', name: '이○○', grade: 1, classNo: 2, number: 5, uniform: '#2A6FC9' },
  { id: 's3', name: '박○○', grade: 2, classNo: 4, number: 21, uniform: '#1B7A64' },
  { id: 's4', name: '최○○', grade: 3, classNo: 1, number: 8, uniform: '#B4610F' },
];

export const SUPPORT_UPDATE_COUNT = 1;
