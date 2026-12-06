import { Gilda_Display, Jost } from "next/font/google"
import { Metadata } from "next"
import type { CSSProperties } from "react"
import Link from "next/link"
import Nav from "@/features/storefront/modules/layout/templates/nav"
import Footer from "@/features/storefront/modules/layout/templates/footer"
import { getStorefrontBrand, storefrontTitle } from "@/features/storefront/lib/data/brand"
import { pageOrigin } from "@/features/storefront/lib/siteOrigin"
import "../styles/rigel.css"

// Rigel: a quiet high-contrast serif for headings and names, a geometric sans for the rest.
const display = Gilda_Display({ subsets: ["latin"], weight: "400", variable: "--font-sf-display" })
const sans = Jost({ subsets: ["latin"], variable: "--font-sf" })

type StorefrontThemeStyle = CSSProperties & { "--sf-theme-hue": number }

export async function MainLayout({ children }: { children: React.ReactNode }) {
  const brand = await getStorefrontBrand()
  const themeStyle: StorefrontThemeStyle = { "--sf-theme-hue": brand.themeHue }

  return (
    <div
      className={`storefront ${sans.variable} ${display.variable} flex min-h-svh flex-col`}
      style={themeStyle}
    >
      {!brand.configured ? (
        <div role="status" className="flex items-center justify-center gap-2 border-b border-[var(--sf-rule)] bg-[var(--sf-sage-mist)] px-4 py-2 text-center text-[length:var(--sf-text-xs)] text-[var(--sf-ink)]">
          <span className="sf-dot" data-tone="warn" aria-hidden="true" />
          Online booking opens soon
        </div>
      ) : null}
      <Nav brandName={brand.name} logoIcon={brand.logoIcon} logoColor={brand.logoColor} />
      <main className="min-w-0 flex-1">{children}</main>
      <Footer brand={brand} />
    </div>
  )
}

/** Link previews: every storefront page shares the salon name and its photo when the link is sent or posted. */
export async function generateMainMetadata(): Promise<Metadata> {
  const [brand, origin] = await Promise.all([getStorefrontBrand(), pageOrigin()])
  if (!brand.configured) return {}
  const image = { url: "/images/salon/interior.webp", alt: brand.name || "Salon" }
  return {
    ...(origin ? { metadataBase: new URL(origin) } : {}),
    openGraph: { type: "website", siteName: brand.name || undefined, locale: "en_US", images: [image] },
    twitter: { card: "summary_large_image", images: [image] },
  }
}

export async function generateNotFoundMetadata(): Promise<Metadata> {
  return { title: await storefrontTitle("Page not found"), description: "Page not found" }
}

export function MainNotFound() {
  return (
    <div className="sf-container sf-page-pad-lg">
      <div className="sf-carton mx-auto max-w-md" data-band="ink">
        <div className="sf-carton-body !gap-5 !p-[var(--sf-space-md)]">
          <h1 className="sf-display text-[length:var(--sf-text-3xl)]">Page not found</h1>
          <p className="text-[length:var(--sf-text-sm)] text-[var(--sf-ink-2)]">The link may be old, or the page was moved.</p>
          <div className="sf-track">
            <Link href="/" className="sf-btn sf-btn-primary">Home</Link>
            <Link href="/services" className="sf-btn sf-btn-quiet">Services</Link>
          </div>
        </div>
      </div>
    </div>
  )
}
