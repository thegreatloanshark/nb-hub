"use client";

// NB Catalog's pages (NoBroker / 3rd Party, Vehicle Loans, Refer & Earn, change log) are the original catalog
// site, served from /catalog-app and shown inside the hub frame. Sign-in and data come from the hub.
export function CatalogFrame({ src, title }: { src: string; title: string }) {
  return <iframe className="catalog-frame" src={src} title={title} />;
}
