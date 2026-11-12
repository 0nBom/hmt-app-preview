export const colors = {
  primary: '#1B7A64',
  primaryPressed: '#146150',
  primarySoft: '#E3F1EC',
  primaryInk: '#2F6A5B',

  blue: '#2A6FC9',
  blueSoft: '#E6EEFA',
  blueInk: '#1F4F94',
  blueBody: '#4B6A95',

  orangeSoft: '#FDEED8',
  orangeInk: '#B4610F',

  scannerBg: '#1F2725',
  scannerAccent: '#D8E86A',
  scannerSuccess: '#5FD39B',

  lime: '#D6E87A',
  limeSoft: '#F3F7DF',
  limeLine: '#8FA235',
  limeInk: '#4E5B12',

  danger: '#D64545',
  crisis: '#B3372B',
  crisisLine: '#C4453A',
  crisisSoft: '#FBE4E1',
  crisisBorder: '#F0D2CE',

  /** 학생 사진 자리(사진이 없을 때 포함) */
  photoBg: '#DDE7E4',
  photoPlaceholder: '#8A9997',

  emblem: '#24346B',
  online: '#2FA36B',

  bg: '#F2F5F4',
  surface: '#FFFFFF',
  line: '#E1E6E4',
  lineStrong: '#D3DAD7',
  track: '#DFE4E2',
  disabled: '#B9C6C2',

  ink: '#1D2725',
  ink2: '#4A5552',
  ink3: '#7C8784',
  ink4: '#A9B2AF',
} as const;

export const radius = {
  sm: 6,
  md: 8,
  lg: 10,
  pill: 999,
} as const;

export const space = {
  gutter: 18,
} as const;

/** 웹 미리보기에서 폰 폭으로 고정할 최대 너비 */
export const MAX_APP_WIDTH = 420;
