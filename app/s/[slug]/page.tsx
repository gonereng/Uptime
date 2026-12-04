import type { Metadata } from "next";
import { loadPublicPage, pageMetadata, PublicStatusPage } from "@/components/PublicStatusPage";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  return pageMetadata(await loadPublicPage({ slug: (await params).slug }));
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <PublicStatusPage page={await loadPublicPage({ slug: (await params).slug })} />;
}
