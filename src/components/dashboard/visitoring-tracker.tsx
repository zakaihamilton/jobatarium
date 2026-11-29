import Script from "next/script";

export function VisitoringTracker() {
  const siteKey = process.env.NEXT_PUBLIC_VISITORING_SITE_KEY?.trim();
  const baseUrl = process.env.NEXT_PUBLIC_VISITORING_BASE_URL?.trim();
  if (!siteKey || !baseUrl) return null;
  try {
    const url = new URL(baseUrl);
    if (
      url.protocol !== "https:" &&
      !(
        process.env.NODE_ENV !== "production" &&
        url.protocol === "http:" &&
        url.hostname === "localhost"
      )
    )
      return null;
    return (
      <Script
        src={`${url.origin}/tracker.js`}
        data-site-key={siteKey}
        strategy="afterInteractive"
      />
    );
  } catch {
    return null;
  }
}
