import * as React from "react";

const PHONE_MAX_WIDTH = 767;
const TABLET_MAX_WIDTH = 1023;

/** Narrow phone layout: small viewport, or a touch phone / phablet under tablet width. */
function matchesPhoneFormFactor() {
  if (typeof window === "undefined") return false;
  const width = window.innerWidth;
  if (width <= PHONE_MAX_WIDTH) return true;
  const touchPhone =
    window.matchMedia("(hover: none) and (pointer: coarse)").matches &&
    width <= TABLET_MAX_WIDTH;
  if (touchPhone) return true;
  return /iPhone|iPod|Android.*Mobile|Windows Phone|webOS/i.test(navigator.userAgent);
}

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(undefined);

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${PHONE_MAX_WIDTH}px)`);
    const onChange = () => {
      setIsMobile(matchesPhoneFormFactor());
    };
    mql.addEventListener("change", onChange);
    window.addEventListener("resize", onChange);
    setIsMobile(matchesPhoneFormFactor());
    return () => {
      mql.removeEventListener("change", onChange);
      window.removeEventListener("resize", onChange);
    };
  }, []);

  return !!isMobile;
}

/** Alias for the concert board’s phone form-factor layout. */
export const useIsPhone = useIsMobile;
