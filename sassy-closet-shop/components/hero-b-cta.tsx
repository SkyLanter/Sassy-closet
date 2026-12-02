import { HERO_B_CTA_EN, HERO_B_CTA_VN, HERO_B_LOOKS_ANCHOR } from "@/components/hero-b-motion";

/**
 * Hero B CTA. The pill is a flex box, so the label sits in one inner span: the
 * " · " separator is a real text node there, keeping its spaces on screen and in
 * the accessible name ("Xem tủ đồ · Shop the closet").
 */
export function HeroBCta() {
  return (
    <a href={HERO_B_LOOKS_ANCHOR} className="hero-b-cta touch-manipulation">
      <span className="hero-b-cta-label">
        <span lang="vi">{HERO_B_CTA_VN}</span>
        {" · "}
        <span lang="en">{HERO_B_CTA_EN}</span>
      </span>
    </a>
  );
}
