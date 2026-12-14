import type { FC } from 'react';
import brandLogoUrl from '../../assets/brand-logo.png';

interface SongSealLogoProps {
  size?: number;
  className?: string;
}

/**
 * 「河科汇」宋代水墨山水品牌 Logo
 */
export const SongSealLogo: FC<SongSealLogoProps> = ({ size = 40, className = '' }) => {
  return (
    <img
      src={brandLogoUrl}
      width={size}
      height={size}
      alt="河科汇 Logo"
      style={{ width: size, height: size }}
      className={`rounded-[22%] object-cover ring-1 ring-black/8 dark:ring-white/15 ${className}`}
    />
  );
};
