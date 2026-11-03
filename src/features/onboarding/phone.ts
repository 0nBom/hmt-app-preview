/** 숫자만 남기고 010-0000-0000 형태로 하이픈을 넣는다 */
export function formatPhone(input: string): string {
  const d = input.replace(/\D/g, '').slice(0, 11);
  if (d.length < 4) return d;
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
}

export function isValidPhone(formatted: string): boolean {
  return /^01[016789]-\d{3,4}-\d{4}$/.test(formatted);
}
