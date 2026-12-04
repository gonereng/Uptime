import type { Metadata } from "next";
import { loadPublicPage, pageMetadata, PublicStatusPage } from "@/components/PublicStatusPage";

// Reached through proxy.ts when a request arrives on a customer's own domain.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ domain: string }> }): Promise<Metadata> {
  return pageMetadata(await loadPublicPage({ domain: decodeURIComponent((await params).domain) }));
}

export default async function Page({ params }: { params: Promise<{ domain: string }> }) {
  return <PublicStatusPage page={await loadPublicPage({ domain: decodeURIComponent((await params).domain) })} />;
}
