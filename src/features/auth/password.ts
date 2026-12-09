/** 새 비밀번호 규칙. 서버 PASSWORD_POLICY 와 같다(15~128자). */
export const PASSWORD_MIN = 15;
export const PASSWORD_MAX = 128;

export type NewPasswordErrors = { next?: string; confirm?: string };

/** 새 비밀번호·확인 입력을 검사한다. 문제가 없으면 빈 객체. */
export function checkNewPassword(current: string, next: string, confirm: string): NewPasswordErrors {
  const errors: NewPasswordErrors = {};
  if (next.length < PASSWORD_MIN) errors.next = `비밀번호는 ${PASSWORD_MIN}자 이상이어야 해요.`;
  else if (next.length > PASSWORD_MAX) errors.next = `비밀번호는 ${PASSWORD_MAX}자까지 쓸 수 있어요.`;
  else if (current && next === current) errors.next = '지금 비밀번호와 다르게 정해주세요.';
  if (!errors.next && confirm !== next) errors.confirm = '두 비밀번호가 달라요.';
  return errors;
}
