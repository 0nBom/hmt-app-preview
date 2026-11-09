import { Image } from 'react-native';

const LOGO = require('../../assets/images/logo.png');
const RATIO = 155 / 41;

export function Logo({ height = 22 }: { height?: number }) {
  return (
    <Image
      source={LOGO}
      style={{ height, width: height * RATIO }}
      resizeMode="contain"
      accessibilityLabel="학생맞춤통합지원 부산광역시교육청"
    />
  );
}
