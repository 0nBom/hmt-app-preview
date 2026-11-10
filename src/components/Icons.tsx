import type { ColorValue } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

type IconProps = { size?: number; color?: ColorValue };

export function CheckIcon({ size = 14, color = '#fff' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path d="M3.5 8.5l3 3 6-6.5" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function LockIcon({ size = 13, color = '#4A5552' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Rect x={3.5} y={7} width={9} height={6.5} rx={1.2} stroke={color} strokeWidth={1.3} />
      <Path d="M5.5 7V5.2a2.5 2.5 0 015 0V7" stroke={color} strokeWidth={1.3} />
    </Svg>
  );
}

export function ClockIcon({ size = 22, color = '#B4610F' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={8} stroke={color} strokeWidth={1.8} />
      <Path d="M12 7.5V12l3 2" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

export function HomeIcon({ size = 14, color = '#2F6A5B' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path
        d="M2.5 7.5L8 3l5.5 4.5V13a.5.5 0 01-.5.5H3a.5.5 0 01-.5-.5z"
        stroke={color}
        strokeWidth={1.3}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function FingerprintIcon({ size = 40, color = '#1B7A64' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round">
      <Path d="M9.5 11.5a8 8 0 0113 0" />
      <Path d="M8.2 17.5a8 8 0 01.6-4" />
      <Path d="M11.5 22.5c-1-1.6-1.5-3.4-1.5-5.5a6 6 0 0112 0v1" />
      <Path d="M16 17v1.5c0 2.2.8 4.2 2.2 5.6" />
      <Path d="M13 17a3 3 0 016 0v1.5c0 1.6.5 3 1.4 4.2" />
      <Path d="M22 21.2c.2 1 .5 1.8 1 2.6" />
      <Path d="M13.2 21.6c.4 1.2 1 2.3 1.8 3.2" />
    </Svg>
  );
}

/** 얼굴 보고 찾기: 네 칸 중 하나가 + */
export function FaceFindIcon({ size = 22, color = '#1B7A64' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round">
      <Rect x={4} y={4} width={6.5} height={6.5} rx={1.5} />
      <Rect x={13.5} y={4} width={6.5} height={6.5} rx={1.5} />
      <Rect x={4} y={13.5} width={6.5} height={6.5} rx={1.5} />
      <Path d="M16.75 13.5v6.5M13.5 16.75H20" strokeLinecap="round" />
    </Svg>
  );
}

export function SearchIcon({ size = 18, color = '#4A5552' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round">
      <Circle cx={9} cy={9} r={5.5} />
      <Path d="M13.2 13.2L16.5 16.5" />
    </Svg>
  );
}

export function AlertIcon({ size = 18, color = '#B3372B' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M10 3L2.5 16.5h15z" />
      <Path d="M10 8.5v3.5" />
      <Circle cx={10} cy={14.2} r={0.5} fill={color} />
    </Svg>
  );
}

export function UserIcon({ size = 24, color = '#2A6FC9' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round">
      <Circle cx={12} cy={8.5} r={3.8} />
      <Path d="M4.5 20c.9-3.6 3.9-5.5 7.5-5.5s6.6 1.9 7.5 5.5" />
    </Svg>
  );
}

export function ChevronRightIcon({ size = 18, color = '#4A5552' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M7.5 4.5L13 10l-5.5 5.5" />
    </Svg>
  );
}

export function TabHomeIcon({ size = 22, color = '#7C8784' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.7} strokeLinejoin="round">
      <Path d="M3.5 10.5L12 4l8.5 6.5V20H3.5z" />
    </Svg>
  );
}

export function PlusIcon({ size = 22, color = '#7C8784' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round">
      <Path d="M12 4.5v15M4.5 12h15" />
    </Svg>
  );
}

export function DocumentIcon({ size = 22, color = '#7C8784' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M6 3.5h8l4 4v13H6z" />
      <Path d="M14 3.5v4h4M9 12.5h6M9 16h6" />
    </Svg>
  );
}

export function StarIcon({ size = 16, color = '#4E5B12' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round">
      <Path d="M10 2.8l2.2 4.6 5 .6-3.7 3.5.9 5-4.4-2.4-4.4 2.4.9-5L2.8 8l5-.6z" />
    </Svg>
  );
}

export function BellIcon({ size = 20, color = '#fff' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M5 13.5V9a5 5 0 0110 0v4.5l1.2 1.5H3.8z" />
      <Path d="M8.3 17a1.8 1.8 0 003.4 0" />
    </Svg>
  );
}

export function PhoneIcon({ size = 18, color = '#fff' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round">
      <Path d="M4.5 3h3l1.5 3.8-2 1.3a9 9 0 004.9 4.9l1.3-2L17 12.5v3a1.5 1.5 0 01-1.6 1.5A13.5 13.5 0 013 4.6 1.5 1.5 0 014.5 3z" />
    </Svg>
  );
}

export function ChevronLeftIcon({ size = 22, color = '#1D2725' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M12.5 4.5L7 10l5.5 5.5" />
    </Svg>
  );
}
